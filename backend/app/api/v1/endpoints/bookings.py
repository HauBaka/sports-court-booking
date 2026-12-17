# pyright: reportAttributeAccessIssue=false
import logging
import math
from datetime import date, datetime, timedelta
from decimal import Decimal
from typing import Literal, Optional, cast
from fastapi import APIRouter, BackgroundTasks, Depends, Query, status
from fastapi.responses import JSONResponse
from sqlalchemy import func, or_
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, selectinload

from app.api.deps import get_current_user, get_db, require_role
from app.core.booking_time import VN_TZ, booking_time_to_utc
from app.core.cancellation import CancellationRefund, calculate_cancellation_refund
from app.core.exceptions import BusinessException
from app.core.pricing import (
    OrderPricingResult,
    PricingRuleIn,
    RuleType,
    ServicePricingInput,
    SlotPricingInput,
    calculate_booking_price,
)
from app.models.booking import Booking, BookingService, BookingSlot
from app.models.facility import Court, CourtSlot, Facility, Service, TimeSlot
from app.models.pricing import Holiday, PricingRule
from app.models.review import Review
from app.models.user import User
from app.models.wallet import Wallet
from app.schemas.booking import BookingCalculatePriceIn, BookingCancelIn, BookingCreateIn
from app.services.review_service import format_review
from app.services.booking_email import build_deposit_confirmation_email, send_email_safely
from app.services.team_post_service import cancel_open_post_for_booking
from app.services.wallet_service import get_system_wallet, get_wallet_by_user, lock_wallets, transfer

logger = logging.getLogger(__name__)

router = APIRouter()

BookingStatus = Literal["PENDING_DEPOSIT", "DEPOSITED", "COMPLETED", "CANCELLED"]


def now_vn() -> datetime:
    """Trả về thời gian hiện tại theo múi giờ Việt Nam (UTC+7)."""
    return datetime.now(VN_TZ)


def _format_utc_timestamp(value: datetime) -> str:
    """Đổi DATETIME giờ Việt Nam trong booking sang UTC trước khi gắn hậu tố Z."""
    return booking_time_to_utc(value).strftime("%Y-%m-%dT%H:%M:%SZ")


def _get_booking(db: Session, booking_id: int, *, for_update: bool = False) -> Booking:
    query = db.query(Booking).filter(Booking.id == booking_id)
    if for_update:
        query = query.with_for_update().populate_existing()
    booking = query.first()
    if booking is None:
        raise BusinessException(status.HTTP_404_NOT_FOUND, "BOOKING_NOT_FOUND", "Không tìm thấy đơn đặt sân.")
    return booking


def _prepare_pricing(
    db: Session,
    court: Court,
    play_date: date,
    court_slots: list[CourtSlot],
    services_in: Optional[list] = None,
) -> tuple[OrderPricingResult, list[ServicePricingInput]]:
    """Helper tính giá dùng chung giữa xem trước (3.2) và tạo đơn (3.3)."""
    # 1. Dịch vụ đi kèm
    service_inputs: list[ServicePricingInput] = []
    if services_in:
        svc_ids = [s.service_id for s in services_in]
        services_db = (
            db.query(Service)
            .filter(
                Service.id.in_(svc_ids),
                Service.facility_id == court.facility_id,
                Service.is_active == True,
            )
            .all()
        )
        services_map = {s.id: s for s in services_db}
        invalid_svc_ids = [sid for sid in svc_ids if sid not in services_map]
        if invalid_svc_ids:
            raise BusinessException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                code="VALIDATION_ERROR",
                message=f"Dịch vụ với ID {invalid_svc_ids} không thuộc cơ sở hoặc đã ngừng cung cấp.",
                details=[
                    {
                        "field": "services",
                        "issue": f"Dịch vụ với ID {invalid_svc_ids} không thuộc cơ sở của sân này.",
                    }
                ],
            )

        for s_in in services_in:
            svc_entity = services_map[s_in.service_id]
            service_inputs.append(
                ServicePricingInput(
                    service_id=svc_entity.id,
                    name=svc_entity.name,
                    unit_price=int(cast(int, svc_entity.unit_price)),
                    quantity=s_in.quantity,
                )
            )

    # 2. Quy tắc định giá
    rules_db = (
        db.query(PricingRule)
        .filter(
            or_(
                PricingRule.applies_to_facility_id == court.facility_id,
                PricingRule.applies_to_facility_id.is_(None),
            )
        )
        .all()
    )
    pricing_rules: list[PricingRuleIn] = [
        PricingRuleIn(
            name=r.name,
            rule_type=RuleType(r.rule_type),
            multiplier=Decimal(str(r.multiplier)),
            applies_to_facility_id=r.applies_to_facility_id,
            start_time=r.start_time,
            end_time=r.end_time,
            day_of_week=r.day_of_week,
            holiday_id=r.holiday_id,
        )
        for r in rules_db
    ]

    # 3. Danh sách ngày lễ
    holidays_db = db.query(Holiday).all()
    holiday_ids: set[int] = set()
    for h in holidays_db:
        if h.holiday_date == play_date:
            holiday_ids.add(h.id)
        elif cast(bool, h.recurring_yearly) and (
            h.holiday_date.month == play_date.month and h.holiday_date.day == play_date.day
        ):
            holiday_ids.add(h.id)

    # 4. SlotPricingInput
    slot_inputs: list[SlotPricingInput] = [
        SlotPricingInput(
            time_slot_id=cs.time_slot_id,
            start_time=cs.time_slot.start_time,
            end_time=cs.time_slot.end_time,
            base_price=int(cast(int, cs.base_price)),
        )
        for cs in court_slots
    ]

    # 5. Gọi hàm tính tiền
    result = calculate_booking_price(
        play_date=play_date,
        slots=slot_inputs,
        rules=pricing_rules,
        holiday_ids=holiday_ids,
        services=service_inputs,
    )
    return result, service_inputs


# ==============================================================================
# 3.2 Xem trước tính tiền đặt sân và tiền cọc (Frontend Zero-Math)
# ==============================================================================
@router.post("/bookings/calculate-price", summary="Xem trước tính tiền đặt sân và tiền cọc")
def calculate_booking_price_preview(
    body: BookingCalculatePriceIn,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    # 1. Kiểm tra sân con tồn tại và đang hoạt động
    court = db.query(Court).filter(Court.id == body.court_id).first()
    if not court or not cast(bool, court.is_active) or not (court.facility and cast(bool, court.facility.is_active)):
        raise BusinessException(
            status_code=status.HTTP_404_NOT_FOUND,
            code="COURT_NOT_FOUND",
            message=f"Sân con với ID {body.court_id} không tồn tại hoặc đã tạm dừng hoạt động.",
        )

    # 2. Kiểm tra khung giờ: Khung không thuộc sân trả 422
    court_slots = (
        db.query(CourtSlot)
        .join(TimeSlot, TimeSlot.id == CourtSlot.time_slot_id)
        .filter(
            CourtSlot.court_id == body.court_id,
            CourtSlot.time_slot_id.in_(body.time_slot_ids),
            CourtSlot.is_active == True,
        )
        .order_by(TimeSlot.start_time)
        .all()
    )
    found_ts_ids = {cs.time_slot_id for cs in court_slots}
    invalid_ts_ids = [ts_id for ts_id in body.time_slot_ids if ts_id not in found_ts_ids]
    if invalid_ts_ids:
        raise BusinessException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            code="VALIDATION_ERROR",
            message=f"Khung giờ với ID {invalid_ts_ids} không thuộc sân hoặc đang không hoạt động.",
            details=[
                {
                    "field": "time_slot_ids",
                    "issue": f"Khung giờ với ID {invalid_ts_ids} không thuộc sân {body.court_id}.",
                }
            ],
        )

    # 3. Tính tiền
    result, _ = _prepare_pricing(
        db=db,
        court=court,
        play_date=body.play_date,
        court_slots=court_slots,
        services_in=body.services,
    )

    # 4. Lấy số dư ví người dùng để kiểm tra điều kiện đặt cọc
    wallet = db.query(Wallet).filter(Wallet.user_id == current_user.id).first()
    current_balance = int(cast(int, wallet.balance)) if wallet else 0
    is_balance_sufficient = current_balance >= result.deposit_amount_required
    balance_after_deposit = (
        current_balance - result.deposit_amount_required
        if is_balance_sufficient
        else current_balance
    )

    facility_name = court.facility.name if court.facility else ""

    return {
        "success": True,
        "message": "Tính toán tiền đặt sân thành công.",
        "data": {
            "court_id": court.id,
            "court_name": court.name,
            "facility_name": facility_name,
            "play_date": body.play_date.strftime("%Y-%m-%d"),
            "time_range": result.time_range,
            "slots_breakdown": [
                {
                    "time_slot_id": sb.time_slot_id,
                    "start_time": sb.start_time,
                    "end_time": sb.end_time,
                    "base_price": sb.base_price,
                    "applied_rule": sb.applied_rule,
                    "multiplier": float(sb.multiplier),
                    "final_price": sb.final_price,
                }
                for sb in result.slots_breakdown
            ],
            "pricing_summary": {
                "subtotal": result.subtotal,
                "service_total": result.service_total,
                "grand_total_amount": result.grand_total_amount,
            },
            "deposit_policy": {
                "policy_rule": "QĐ4 - Bắt buộc đặt cọc 30% tổng tiền qua ví nội bộ",
                "deposit_percentage": result.deposit_percentage,
                "deposit_amount_required": result.deposit_amount_required,
                "remaining_amount_due_at_court": result.remaining_amount_due_at_court,
            },
            "user_wallet_status": {
                "current_balance": current_balance,
                "is_balance_sufficient": is_balance_sufficient,
                "balance_after_deposit": balance_after_deposit,
            },
        },
    }


# ==============================================================================
# 3.4 Thanh toán tiền cọc 30% qua ví nội bộ (DEPOSITED + sinh DEPOSIT)
# ==============================================================================
@router.post("/bookings/{id}/deposit", summary="Thanh toán tiền cọc qua ví nội bộ")
def pay_deposit(
    id: int,
    background_tasks: BackgroundTasks,
    current_user: User = Depends(require_role("customer", "owner")),
    db: Session = Depends(get_db),
):
    try:
        # Cùng thứ tự khóa với luồng hủy và kết toán: đơn trước, ví sau.
        booking = _get_booking(db, id, for_update=True)
        if booking.user_id != current_user.id:
            raise BusinessException(
                status.HTTP_403_FORBIDDEN, "AUTH_FORBIDDEN", "Bạn không có quyền thanh toán cọc cho đơn này."
            )

        # Bước 1: khóa ví khách + ví hệ thống theo wallet.id tăng dần.
        customer_wallet = get_wallet_by_user(db, current_user.id)
        system_wallet = get_system_wallet(db)
        lock_wallets(db, [customer_wallet.id, system_wallet.id])

        # Lấy giờ SAU khi có khóa: chờ khóa có thể kéo dài qua hold_expires_at,
        # dùng giờ lấy trước đó sẽ cho cọc nhầm đơn đã hết hạn.
        now = now_vn().replace(tzinfo=None)  # bookings lưu giờ VN (UTC+7), cùng quy ước với 3.3/3.7

        # Bước 2: chuyển trạng thái có điều kiện; rowcount = 0 → hết hạn / đã đổi trạng thái / gửi trùng.
        updated = (
            db.query(Booking)
            .filter(Booking.id == id, Booking.status == "PENDING_DEPOSIT", Booking.hold_expires_at > now)
            .update({"status": "DEPOSITED", "hold_expires_at": None}, synchronize_session=False)
        )
        if updated != 1:
            raise BusinessException(
                status.HTTP_400_BAD_REQUEST,
                "CANNOT_DEPOSIT_EXPIRED_BOOKING",
                "Đơn đã quá hạn giữ chỗ hoặc không còn ở trạng thái chờ cọc, không thể thanh toán cọc.",
            )

        # Bước 3-5: kiểm tra số dư, trừ/cộng ví, ghi DEPOSIT (một chỗ duy nhất trong transfer()).
        tx = transfer(
            db,
            type="DEPOSIT",
            amount=booking.deposit_amount,
            from_wallet_id=customer_wallet.id,
            to_wallet_id=system_wallet.id,
            related_booking_id=booking.id,
        )
        db.commit()  # Bước 6
    except Exception:
        db.rollback()
        raise

    db.refresh(booking)

    # FR-25: gửi mail sau commit. Soạn nội dung ngay (session còn mở), gửi nền; lỗi nào cũng chỉ ghi log.
    try:
        subject, html = build_deposit_confirmation_email(booking, current_user)
        background_tasks.add_task(send_email_safely, current_user.email, subject, html)
    except Exception:  # noqa: BLE001
        logger.exception("Không soạn được email xác nhận cọc cho đơn %s", booking.id)

    return {
        "success": True,
        "message": "Thanh toán cọc 30% thành công. Đơn đặt sân đã được xác nhận.",
        "data": {
            "booking_id": booking.id,
            "status": booking.status,
            "deposit_amount_paid": tx.amount,
            "remaining_amount_due_at_court": booking.total_amount - tx.amount,
            "wallet_balance_remaining": tx.balance_after,
            "transaction_type": "DEPOSIT",
        },
    }

# ==============================================================================
# 3.3 Tạo lịch đặt sân và giữ chỗ tạm (SCB-145)
# ==============================================================================
@router.post("/bookings", summary="Tạo lịch đặt sân và giữ chỗ tạm")
def create_booking(
    body: BookingCreateIn,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """
    Quy trình 6 bước tạo đơn giữ chỗ tạm thời trong Database Transaction (ACID):
    - Bước 1: Dọn dẹp lười (Lazy release) các đơn PENDING_DEPOSIT đã quá hạn trên các khung đang đặt.
    - Bước 2: Khóa dòng và kiểm tra xung đột (SELECT ... FOR UPDATE). Trả 409 SLOT_ALREADY_BOOKED nếu trùng.
    - Bước 3: Kiểm tra điều kiện mở cửa và thời gian bắt đầu chơi (start_at <= :now -> 400 INVALID_BOOKING_TIME).
    - Bước 4: Tính tiền bằng SCB-140, thiết lập hold_expires_at = MIN(:now + 10 phút, start_at).
    - Bước 5: Tạo đơn bookings (PENDING_DEPOSIT), booking_slots và booking_services.
    - Bước 6: Commit Transaction. Chưa trừ tiền ví, chưa có giao dịch ví.
    """
    # Kiểm tra sân con tồn tại và đang hoạt động
    court = db.query(Court).filter(Court.id == body.court_id).first()
    if not court or not cast(bool, court.is_active) or not (court.facility and cast(bool, court.facility.is_active)):
        raise BusinessException(
            status_code=status.HTTP_404_NOT_FOUND,
            code="COURT_NOT_FOUND",
            message=f"Sân con với ID {body.court_id} không tồn tại hoặc đã tạm dừng hoạt động.",
        )
    if current_user.has_role("owner") and court.facility.owner_id == current_user.id:
        raise BusinessException(
            status_code=status.HTTP_400_BAD_REQUEST,
            code="CANNOT_BOOK_OWN_FACILITY",
            message="Chủ sân không thể đặt sân tại cơ sở của mình.",
        )

    # Lấy các khung giờ thuộc sân con
    court_slots = (
        db.query(CourtSlot)
        .join(TimeSlot, TimeSlot.id == CourtSlot.time_slot_id)
        .filter(
            CourtSlot.court_id == body.court_id,
            CourtSlot.time_slot_id.in_(body.time_slot_ids),
            CourtSlot.is_active == True,
        )
        .order_by(TimeSlot.start_time)
        .all()
    )
    found_ts_ids = {cs.time_slot_id for cs in court_slots}
    invalid_ts_ids = [ts_id for ts_id in body.time_slot_ids if ts_id not in found_ts_ids]
    if invalid_ts_ids:
        raise BusinessException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            code="VALIDATION_ERROR",
            message=f"Khung giờ với ID {invalid_ts_ids} không thuộc sân hoặc đang không hoạt động.",
            details=[
                {
                    "field": "time_slot_ids",
                    "issue": f"Khung giờ với ID {invalid_ts_ids} không thuộc sân {body.court_id}.",
                }
            ],
        )

    # Kiểm tra cả giờ sân và giờ cơ sở, kể cả khi court_slots còn active sau khi đổi lịch.
    open_time = max(court.open_time, court.facility.open_time)
    close_time = min(court.close_time, court.facility.close_time)
    if any(
        not (open_time <= cs.time_slot.start_time < cs.time_slot.end_time <= close_time)
        for cs in court_slots
    ):
        raise BusinessException(
            status_code=status.HTTP_400_BAD_REQUEST,
            code="INVALID_BOOKING_TIME",
            message="Toàn bộ khung giờ đặt phải nằm trong giờ mở cửa của sân và cơ sở.",
        )

    # Bước 3: Kiểm tra thời gian bắt đầu chơi (DAT-04)
    min_start_time = min(cs.time_slot.start_time for cs in court_slots)
    start_at = datetime.combine(body.play_date, min_start_time)
    current_vn = now_vn()
    current_time = current_vn.replace(tzinfo=None)

    if start_at <= current_time:
        raise BusinessException(
            status_code=status.HTTP_400_BAD_REQUEST,
            code="INVALID_BOOKING_TIME",
            message="Thời gian bắt đầu chơi phải ở tương lai, không thể đặt khung giờ đã qua hoặc đang diễn ra.",
        )

    # BẮT ĐẦU TRANSACTION KIỂM SOÁT ĐỒNG THỜI VÀ LAZY RELEASE
    # Bước 1: Dọn dẹp lười (Lazy release) các đơn PENDING_DEPOSIT đã quá hạn trên chính các khung giờ này
    expired_slots = (
        db.query(BookingSlot)
        .join(Booking, Booking.id == BookingSlot.booking_id)
        .filter(
            BookingSlot.court_id == body.court_id,
            BookingSlot.play_date == body.play_date,
            BookingSlot.time_slot_id.in_(body.time_slot_ids),
            Booking.status == "PENDING_DEPOSIT",
            Booking.hold_expires_at <= current_time,
            BookingSlot.released_at.is_(None),
        )
        .all()
    )
    if expired_slots:
        exp_booking_ids = list({s.booking_id for s in expired_slots})
        db.query(Booking).filter(
            Booking.id.in_(exp_booking_ids),
            Booking.status == "PENDING_DEPOSIT",
            Booking.hold_expires_at <= current_time,
        ).update(
            {
                Booking.status: "CANCELLED",
                Booking.cancelled_at: current_time,
                Booking.cancel_reason: "Hết hạn giữ chỗ 10 phút",
            },
            synchronize_session=False,
        )
        db.query(BookingSlot).filter(
            BookingSlot.booking_id.in_(exp_booking_ids),
            BookingSlot.released_at.is_(None),
        ).update(
            {BookingSlot.released_at: current_time},
            synchronize_session=False,
        )
        db.flush()

    # Bước 2: Khóa dòng và kiểm tra xung đột (SELECT ... FOR UPDATE)
    # Khóa các dòng court_slots theo thứ tự time_slot_id để serialize concurrent requests và chống race condition
    db.query(CourtSlot).filter(
        CourtSlot.court_id == body.court_id,
        CourtSlot.time_slot_id.in_(body.time_slot_ids),
    ).order_by(CourtSlot.time_slot_id).with_for_update().all()

    # Kiểm tra xem có khung giờ nào đang bị giữ hoặc đã đặt cọc hay không
    conflicting_slots = (
        db.query(BookingSlot)
        .filter(
            BookingSlot.court_id == body.court_id,
            BookingSlot.play_date == body.play_date,
            BookingSlot.time_slot_id.in_(body.time_slot_ids),
            BookingSlot.released_at.is_(None),
        )
        .with_for_update()
        .all()
    )
    if conflicting_slots:
        raise BusinessException(
            status_code=status.HTTP_409_CONFLICT,
            code="SLOT_ALREADY_BOOKED",
            message="Một hoặc nhiều khung giờ đã có người đặt cọc hoặc đang trong thời gian giữ chỗ hợp lệ.",
        )

    # Bước 4: Tính tiền & thiết lập thời hạn giữ chỗ
    result, service_inputs = _prepare_pricing(
        db=db,
        court=court,
        play_date=body.play_date,
        court_slots=court_slots,
        services_in=body.services,
    )

    # hold_expires_at không vượt quá start_at (DAT-03)
    hold_expires_at = min(current_time + timedelta(minutes=10), start_at)

    # Bước 5: Tạo bản ghi bookings và booking_slots
    try:
        booking = Booking(
            user_id=current_user.id,
            court_id=body.court_id,
            play_date=body.play_date,
            start_at=start_at,
            status="PENDING_DEPOSIT",
            subtotal=result.subtotal,
            service_total=result.service_total,
            total_amount=result.grand_total_amount,
            deposit_amount=result.deposit_amount_required,
            deposit_percent=result.deposit_percentage,
            hold_expires_at=hold_expires_at,
            cancelled_at=None,
            cancel_reason=None,
        )
        db.add(booking)
        db.flush()

        slots_map = {sb.time_slot_id: sb for sb in result.slots_breakdown}
        for ts_id in body.time_slot_ids:
            sb = slots_map[ts_id]
            db.add(
                BookingSlot(
                    booking_id=booking.id,
                    court_id=body.court_id,
                    play_date=body.play_date,
                    time_slot_id=ts_id,
                    base_price=sb.base_price,
                    final_price=sb.final_price,
                    multiplier=Decimal(str(sb.multiplier)),
                    released_at=None,
                )
            )

        if service_inputs:
            for s_in in service_inputs:
                db.add(
                    BookingService(
                        booking_id=booking.id,
                        service_id=s_in.service_id,
                        quantity=s_in.quantity,
                        unit_price=s_in.unit_price,
                        total_price=s_in.quantity * s_in.unit_price,
                    )
                )

        db.commit()
    except IntegrityError as exc:
        db.rollback()
        # Chỉ vi phạm uq_no_double_booking mới là đặt trùng (đơn khác vừa giữ khung giữa lúc kiểm tra và lúc ghi).
        # Lỗi CSDL khác (CHECK, FK...) là lỗi hệ thống: ghi log và trả 500, không che thành 409.
        if "uq_no_double_booking" in str(exc.orig):
            raise BusinessException(
                status_code=status.HTTP_409_CONFLICT,
                code="SLOT_ALREADY_BOOKED",
                message="Một hoặc nhiều khung giờ đã có người đặt cọc hoặc đang trong thời gian giữ chỗ hợp lệ.",
            )
        logger.exception(
            "Lỗi CSDL khi tạo đơn: court_id=%s play_date=%s time_slot_ids=%s",
            body.court_id, body.play_date, body.time_slot_ids,
        )
        raise BusinessException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            code="INTERNAL_SERVER_ERROR",
            message="Không tạo được đơn do lỗi hệ thống. Vui lòng thử lại sau.",
        )

    # Bước 6: Trả về kết quả 201 Created
    start_at_str = _format_utc_timestamp(start_at)
    hold_expires_at_str = _format_utc_timestamp(hold_expires_at)

    return JSONResponse(
        status_code=status.HTTP_201_CREATED,
        content={
            "success": True,
            "message": "Giữ chỗ tạm thời thành công. Vui lòng thanh toán cọc trong vòng 10 phút.",
            "data": {
                "booking_id": booking.id,
                "court_id": court.id,
                "court_name": court.name,
                "play_date": body.play_date.strftime("%Y-%m-%d"),
                "start_at": start_at_str,
                "status": "PENDING_DEPOSIT",
                "total_amount": booking.total_amount,
                "deposit_amount_required": booking.deposit_amount,
                "hold_expires_at": hold_expires_at_str,
            },
        },
    )


# ==============================================================================
# 3.5 Tra cứu danh sách lịch đặt sân (phân quyền theo vai trò)
# ==============================================================================
@router.get("/bookings", summary="Tra cứu danh sách lịch đặt sân")
def list_bookings(
    booking_status: Optional[BookingStatus] = Query(None, alias="status"),
    facility_id: Optional[int] = Query(None),
    court_id: Optional[int] = Query(None),
    from_date: Optional[date] = Query(None, description="Lọc play_date từ ngày (YYYY-MM-DD, tính cả ngày này)"),
    to_date: Optional[date] = Query(None, description="Lọc play_date đến ngày (YYYY-MM-DD, tính cả ngày này)"),
    page: int = Query(1, ge=1),
    limit: int = Query(10, ge=1, le=100),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if from_date is not None and to_date is not None and from_date > to_date:
        raise BusinessException(
            status.HTTP_400_BAD_REQUEST, "INVALID_REQUEST", "from_date không được sau to_date."
        )

    query = (
        db.query(
            Booking,
            Court.name.label("court_name"),
            Facility.id.label("facility_id"),
            Facility.name.label("facility_name"),
            User.name.label("customer_name"),
            User.phone.label("customer_phone"),
        )
        .join(Court, Court.id == Booking.court_id)
        .join(Facility, Facility.id == Court.facility_id)
        .join(User, User.id == Booking.user_id)
    )

    # Phạm vi theo vai trò đặt trước, bộ lọc của client chỉ thu hẹp thêm trong phạm vi đó.
    is_admin = current_user.has_role("admin")
    is_owner = current_user.has_role("owner")
    if not is_admin:
        if is_owner:
            query = query.filter(or_(Facility.owner_id == current_user.id, Booking.user_id == current_user.id))
        else:
            query = query.filter(Booking.user_id == current_user.id)

    if booking_status is not None:
        query = query.filter(Booking.status == booking_status)
    if facility_id is not None:
        query = query.filter(Court.facility_id == facility_id)
    if court_id is not None:
        query = query.filter(Booking.court_id == court_id)
    if from_date is not None:
        query = query.filter(Booking.play_date >= from_date)
    if to_date is not None:
        query = query.filter(Booking.play_date <= to_date)

    total = query.count()
    rows = (
        query.order_by(Booking.play_date.desc(), Booking.start_at.desc(), Booking.id.desc())
        .offset((page - 1) * limit)
        .limit(limit)
        .all()
    )

    # Giờ kết thúc khung cuối của các đơn trong trang, tính cả khung đã nhả khi hủy.
    end_times = dict(
        db.query(BookingSlot.booking_id, func.max(TimeSlot.end_time))
        .join(TimeSlot, TimeSlot.id == BookingSlot.time_slot_id)
        .filter(BookingSlot.booking_id.in_([row.Booking.id for row in rows]))
        .group_by(BookingSlot.booking_id)
        .all()
    )

    data = []
    for row in rows:
        b = row.Booking
        end_time = end_times.get(b.id)
        item = {
            "id": b.id,
            "user_id": b.user_id,
            "facility_id": row.facility_id,
            "facility_name": row.facility_name,
            "court_id": b.court_id,
            "court_name": row.court_name,
            "play_date": b.play_date.strftime("%Y-%m-%d"),
            "start_at": _format_utc_timestamp(b.start_at),
            "end_at": _format_utc_timestamp(datetime.combine(b.play_date, end_time)) if end_time else None,
            "total_amount": b.total_amount,
            "deposit_amount": b.deposit_amount,
            "status": b.status,
            "created_at": b.created_at.strftime("%Y-%m-%dT%H:%M:%SZ"),
        }
        # Thông tin liên hệ của người đặt chỉ trả cho chủ sân và admin.
        if is_admin or is_owner:
            item["customer_name"] = row.customer_name
            item["customer_phone"] = row.customer_phone
        data.append(item)

    return {
        "success": True,
        "message": "Lấy danh sách lịch đặt sân thành công.",
        "data": data,
        "meta": {
            "page": page,
            "limit": limit,
            "total": total,
            "total_pages": math.ceil(total / limit),
        },
    }


# ==============================================================================
# 3.6 Xem chi tiết đơn đặt sân
# ==============================================================================
@router.get("/bookings/{id}", summary="Xem chi tiết đơn đặt sân")
def get_booking_detail(
    id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    booking = (
        db.query(Booking)
        .options(selectinload(Booking.slots), selectinload(Booking.services).selectinload(BookingService.service))
        .filter(Booking.id == id)
        .first()
    )
    if not booking:
        raise BusinessException(status.HTTP_404_NOT_FOUND, "BOOKING_NOT_FOUND", "Không tìm thấy đơn đặt sân.")

    court = booking.court
    facility = court.facility
    if not (
        current_user.has_role("admin")
        or booking.user_id == current_user.id
        or facility.owner_id == current_user.id
    ):
        raise BusinessException(status.HTTP_403_FORBIDDEN, "AUTH_FORBIDDEN", "Bạn không có quyền xem đơn đặt sân này.")

    review = db.query(Review).filter(Review.booking_id == booking.id).first()

    return {
        "success": True,
        "message": "Lấy chi tiết đơn đặt sân thành công.",
        "data": {
            "id": booking.id,
            "user_id": booking.user_id,
            "customer_name": db.query(User.name).filter(User.id == booking.user_id).scalar(),
            "court_id": court.id,
            "court_name": court.name,
            "facility_name": facility.name,
            "play_date": booking.play_date.strftime("%Y-%m-%d"),
            "start_at": _format_utc_timestamp(booking.start_at),
            "status": booking.status,
            "slots": [
                {
                    "time_slot_id": s.time_slot_id,
                    "start_time": s.time_slot.start_time.strftime("%H:%M:%S"),
                    "end_time": s.time_slot.end_time.strftime("%H:%M:%S"),
                    "base_price": s.base_price,
                    "multiplier": float(s.multiplier),
                    "final_price": s.final_price,
                }
                for s in sorted(booking.slots, key=lambda s: s.time_slot.start_time)
            ],
            "services": [
                {
                    "service_id": s.service_id,
                    "name": s.service.name,
                    "quantity": s.quantity,
                    "unit_price": s.unit_price,
                    "total_price": s.total_price,
                }
                for s in sorted(booking.services, key=lambda s: s.id)
            ],
            # Số đã chốt lúc tạo đơn, không tính lại theo bảng giá hiện tại (QĐ2)
            "pricing_summary": {
                "subtotal": booking.subtotal,
                "service_total": booking.service_total,
                "total_amount": booking.total_amount,
                "deposit_amount": booking.deposit_amount,
                "remaining_amount_due_at_court": booking.total_amount - booking.deposit_amount,
            },
            "hold_expires_at": (
                _format_utc_timestamp(booking.hold_expires_at) if booking.hold_expires_at else None
            ),
            "cancelled_at": _format_utc_timestamp(booking.cancelled_at) if booking.cancelled_at else None,
            "cancel_reason": booking.cancel_reason,
            "review": format_review(review) if review else None,
        },
    }


# ==============================================================================
# 4.3 Xác nhận hoàn tất buổi chơi và kết toán cọc cho chủ sân (COMPLETED + sinh SETTLE)
# ==============================================================================
@router.post("/bookings/{id}/complete", summary="Xác nhận hoàn tất buổi chơi và kết toán cọc")
def complete_booking(
    id: int,
    current_user: User = Depends(require_role("owner", "admin")),
    db: Session = Depends(get_db),
):
    booking = db.query(Booking).filter(Booking.id == id).first()
    if not booking:
        raise BusinessException(status.HTTP_404_NOT_FOUND, "BOOKING_NOT_FOUND", "Không tìm thấy đơn đặt sân.")
    owner_id = booking.court.facility.owner_id
    if not current_user.has_role("admin") and owner_id != current_user.id:
        raise BusinessException(
            status.HTTP_403_FORBIDDEN, "AUTH_FORBIDDEN", "Bạn không có quyền kết toán đơn của cơ sở này."
        )

    try:
        system_wallet_id = get_system_wallet(db).id
        owner_wallet_id = get_wallet_by_user(db, owner_id).id
        # Đóng transaction chỉ đọc ở trên để transaction ghi bắt đầu bằng lệnh khóa. Nếu không, MariaDB bật
        # innodb_snapshot_isolation (mặc định từ 11.6) báo lỗi khi dòng cần khóa vừa được request khác sửa.
        db.rollback()

        # Bước 1: khóa đơn rồi mới đọc trạng thái (quyền đã kiểm ở trên, chủ cơ sở không đổi).
        # populate_existing() bỏ giá trị cũ trong session.
        locked = db.query(Booking).filter(Booking.id == id).with_for_update().populate_existing().one()
        if locked.status != "DEPOSITED":
            raise BusinessException(
                status.HTTP_400_BAD_REQUEST,
                "CANNOT_SETTLE_BOOKING",
                "Chỉ kết toán được đơn đang ở trạng thái đã đặt cọc.",
            )
        # Bước 2: chỉ kết toán khi đã đến giờ chơi (start_at lưu giờ VN).
        if now_vn().replace(tzinfo=None) < cast(datetime, locked.start_at):
            raise BusinessException(
                status.HTTP_400_BAD_REQUEST,
                "CANNOT_SETTLE_BEFORE_START",
                "Buổi chơi chưa diễn ra, không thể kết toán cọc cho chủ sân.",
            )
        amount = locked.deposit_amount

        # Bước 3-6: transfer() khóa hai ví theo wallet.id tăng dần (lock_wallets), trừ ví hệ thống,
        # cộng ví chủ sân và ghi SETTLE.
        transfer(
            db,
            type="SETTLE",
            amount=amount,
            from_wallet_id=system_wallet_id,
            to_wallet_id=owner_wallet_id,
            related_booking_id=id,
        )
        locked.status = "COMPLETED"  # Bước 7
        db.commit()  # Bước 8
    except Exception:
        db.rollback()
        raise

    return {
        "success": True,
        "message": "Xác nhận hoàn tất buổi chơi và kết toán tiền cọc cho chủ sân thành công.",
        "data": {
            "booking_id": id,
            "status": "COMPLETED",
            "settled_deposit_amount": amount,
            "transferred_to_owner_wallet_id": owner_wallet_id,
            "transaction_type": "SETTLE",
        },
    }


# ==============================================================================
# 3.7 Dọn dẹp và nhả giữ chỗ hết hạn (SCB-146)
# ==============================================================================
def expire_holds_job(db: Session, now: Optional[datetime] = None) -> dict:
    """Hàm quét và dọn dẹp các đơn PENDING_DEPOSIT hết hạn giữ chỗ (dùng cho Cron và Endpoint Admin)."""
    if now is None:
        now = now_vn().replace(tzinfo=None)

    # 1. Tìm các đơn PENDING_DEPOSIT có hold_expires_at <= now
    expired_bookings = (
        db.query(Booking)
        .filter(
            Booking.status == "PENDING_DEPOSIT",
            Booking.hold_expires_at <= now,
        )
        .all()
    )
    if not expired_bookings:
        return {
            "total_expired_bookings_cancelled": 0,
            "total_slots_released": 0,
            "executed_at": _format_utc_timestamp(now),
        }

    expired_booking_ids = [b.id for b in expired_bookings]

    # 2. Cập nhật bookings sang CANCELLED
    updated_bookings_count = (
        db.query(Booking)
        .filter(
            Booking.id.in_(expired_booking_ids),
            Booking.status == "PENDING_DEPOSIT",
        )
        .update(
            {
                Booking.status: "CANCELLED",
                Booking.cancelled_at: now,
                Booking.cancel_reason: "Hết hạn giữ chỗ 10 phút",
            },
            synchronize_session=False,
        )
    )

    # 3. Cập nhật booking_slots sang released_at = now
    updated_slots_count = (
        db.query(BookingSlot)
        .filter(
            BookingSlot.booking_id.in_(expired_booking_ids),
            BookingSlot.released_at.is_(None),
        )
        .update(
            {BookingSlot.released_at: now},
            synchronize_session=False,
        )
    )

    db.commit()

    return {
        "total_expired_bookings_cancelled": updated_bookings_count,
        "total_slots_released": updated_slots_count,
        "executed_at": _format_utc_timestamp(now),
    }


@router.post(
    "/admin/bookings/expire-holds",
    summary="Dọn dẹp và nhả giữ chỗ hết hạn (Admin / Test)",
    tags=["Bookings"],
)
def trigger_expire_holds(
    current_user: User = Depends(require_role("admin")),
    db: Session = Depends(get_db),
):
    """Endpoint cho phép Admin hoặc kịch bản kiểm thử CI/CD kích hoạt dọn dẹp giữ chỗ hết hạn ngay lập tức."""
    result = expire_holds_job(db)
    return {
        "success": True,
        "message": "Quét và dọn dẹp các lịch giữ chỗ hết hạn thành công.",
        "data": result,
    }


_CANCELLATION_RULES = {
    80: "QĐ5.1 - Hủy từ 24 giờ trở lên trước giờ chơi (Hoàn 80% cọc)",
    50: "QĐ5.2 - Hủy từ 12 giờ đến dưới 24 giờ trước giờ chơi (Hoàn 50% cọc)",
    0: "QĐ5.3 - Hủy dưới 12 giờ trước giờ chơi (Không hoàn cọc)",
}
_CANNOT_CANCEL_MESSAGE = "Chỉ có thể hủy đơn đang chờ cọc hoặc đã cọc trước giờ bắt đầu chơi."
_require_cancellation_role = require_role("customer", "owner", "admin")


def _evaluate_cancellation(
    booking: Booking, current_user: User, now: datetime
) -> tuple[float, CancellationRefund]:
    if booking.user_id != current_user.id and not current_user.has_role("admin"):
        raise BusinessException(
            status.HTTP_403_FORBIDDEN, "AUTH_FORBIDDEN", "Bạn không có quyền hủy đơn đặt sân này."
        )

    time_until_start = booking_time_to_utc(booking.start_at) - booking_time_to_utc(now)
    if booking.status not in ("PENDING_DEPOSIT", "DEPOSITED") or time_until_start <= timedelta(0):
        raise BusinessException(status.HTTP_400_BAD_REQUEST, "CANNOT_CANCEL_BOOKING", _CANNOT_CANCEL_MESSAGE)

    amounts = CancellationRefund(0, 0, 0)
    if booking.status == "DEPOSITED":
        amounts = calculate_cancellation_refund(booking.deposit_amount, booking.start_at, now)
    return round(time_until_start.total_seconds() / 3600, 1), amounts


@router.get("/bookings/{id}/cancel-preview", summary="Xem trước số tiền hoàn khi hủy lịch")
def preview_booking_cancellation(
    id: int,
    current_user: User = Depends(_require_cancellation_role),
    db: Session = Depends(get_db),
):
    booking = _get_booking(db, id)
    now = now_vn()
    hours_until_start, amounts = _evaluate_cancellation(booking, current_user, now)
    if booking.status == "PENDING_DEPOSIT":
        rule = "Đơn chưa thanh toán cọc"
        penalty_percentage = 0
        display_message = "Đơn chưa thanh toán cọc nên không có tiền cọc để hoàn."
    else:
        rule = _CANCELLATION_RULES[amounts.refund_percentage]
        penalty_percentage = 100 - amounts.refund_percentage
        refund_text = f"{amounts.refund:,}".replace(",", ".")
        recipient = "bạn" if booking.user_id == current_user.id else "người đặt sân"
        display_message = (
            f"Khi xác nhận hủy, {recipient} sẽ được hoàn {refund_text} VNĐ vào ví nội bộ theo QĐ5."
        )

    return {
        "success": True,
        "message": "Tính toán chính sách hoàn cọc thành công.",
        "data": {
            "booking_id": booking.id,
            "deposit_amount_paid": amounts.refund + amounts.forfeit,
            "schedule_info": {
                "play_date": booking.play_date.isoformat(),
                "start_at": _format_utc_timestamp(booking.start_at),
            },
            "cancellation_evaluation": {
                "evaluated_at": _format_utc_timestamp(now),
                "hours_until_start": hours_until_start,
                "rule_matched": rule,
                "refund_percentage": amounts.refund_percentage,
                "penalty_percentage": penalty_percentage,
            },
            "financial_result": {
                "refund_amount_to_player": amounts.refund,
                "penalty_amount_to_facility": amounts.forfeit,
                "customer_display_message": (
                    f"Bạn đang yêu cầu hủy trước giờ chơi {hours_until_start:g} giờ. {display_message}"
                ),
            },
        },
    }


def _refund_cancelled_booking(db: Session, booking: Booking, amounts: CancellationRefund) -> int:
    customer_wallet = get_wallet_by_user(db, booking.user_id)
    if not (amounts.refund or amounts.forfeit):
        return customer_wallet.balance

    system_wallet = get_system_wallet(db)
    transfers = []
    if amounts.refund:
        transfers.append(("REFUND", amounts.refund, customer_wallet.id))
    if amounts.forfeit:
        owner_wallet = get_wallet_by_user(db, booking.court.facility.owner_id)
        transfers.append(("FORFEIT", amounts.forfeit, owner_wallet.id))

    # Khóa tất cả ví sẽ ghi theo cùng một thứ tự trước khi transfer khóa từng cặp ví.
    lock_wallets(db, [system_wallet.id, *(wallet_id for _, _, wallet_id in transfers)])
    for transaction_type, amount, wallet_id in transfers:
        transfer(
            db,
            type=transaction_type,
            amount=amount,
            from_wallet_id=system_wallet.id,
            to_wallet_id=wallet_id,
            related_booking_id=booking.id,
        )
    return customer_wallet.balance


@router.post("/bookings/{id}/cancel", summary="Hủy lịch đặt sân và xử lý hoàn cọc")
def cancel_booking(
    id: int,
    body: BookingCancelIn,
    current_user: User = Depends(_require_cancellation_role),
    db: Session = Depends(get_db),
):
    try:
        booking = _get_booking(db, id, for_update=True)
        now = now_vn()
        hours_until_start, amounts = _evaluate_cancellation(booking, current_user, now)
        cancelled_at = now.replace(tzinfo=None)  # DATETIME của booking lưu theo giờ Việt Nam.
        updated = (
            db.query(Booking)
            .filter(Booking.id == id, Booking.status == booking.status)
            .update(
                {
                    Booking.status: "CANCELLED",
                    Booking.cancelled_at: cancelled_at,
                    Booking.cancel_reason: body.cancel_reason,
                },
                synchronize_session=False,
            )
        )
        if updated != 1:
            raise BusinessException(status.HTTP_400_BAD_REQUEST, "CANNOT_CANCEL_BOOKING", _CANNOT_CANCEL_MESSAGE)

        db.query(BookingSlot).filter(BookingSlot.booking_id == id, BookingSlot.released_at.is_(None)).update(
            {BookingSlot.released_at: cancelled_at}, synchronize_session=False
        )
        cancel_open_post_for_booking(db, id)  # Bước 3b
        customer_balance = _refund_cancelled_booking(db, booking, amounts)
        db.commit()
    except Exception:
        db.rollback()
        raise

    return {
        "success": True,
        "message": "Hủy đơn đặt sân thành công. Tiền cọc đã được xử lý tự động theo quy định.",
        "data": {
            "booking_id": id,
            "status": "CANCELLED",
            "hours_until_start": hours_until_start,
            "refund_percentage": amounts.refund_percentage,
            "refunded_to_customer_wallet": amounts.refund,
            "compensated_to_facility_wallet": amounts.forfeit,
            "customer_new_wallet_balance": customer_balance,
        },
    }
