# pyright: reportAttributeAccessIssue=false, reportArgumentType=false
import math
import re
from datetime import date, datetime, time, timezone
from typing import Annotated, Optional

from fastapi import APIRouter, Depends, Query, status
from pydantic import BeforeValidator
from sqlalchemy import case, or_
from sqlalchemy.orm import Session

from app.api.deps import get_db, require_role
from app.core.booking_time import VN_TZ
from app.core.exceptions import BusinessException
from app.models.user import User
from app.models.wallet import Wallet, WalletTransaction
from app.schemas.wallet import TxType, WalletTopupRequest
from app.services.wallet_service import get_wallet_by_user, transfer

router = APIRouter()

_MAX_TOPUP_AMOUNT = 50_000_000


def _parse_amount(raw) -> int:
    """Chỉ nhận số nguyên dương; 0, âm, có phần lẻ, chuỗi, bool đều bị từ chối."""
    if isinstance(raw, float) and raw.is_integer():
        raw = int(raw)
    if not isinstance(raw, int) or isinstance(raw, bool) or raw <= 0:
        raise BusinessException(
            status.HTTP_400_BAD_REQUEST,
            "DEPOSIT_AMOUNT_INVALID",
            "Số tiền cấp phải là số nguyên lớn hơn 0 VNĐ.",
        )
    return raw


# ==============================================================================
# 5.3 Admin nạp tiền trải nghiệm vào ví người dùng (TOPUP)
# ==============================================================================
@router.post("/admin/wallet-topups", summary="Admin nạp tiền vào ví người dùng")
def admin_topup(
    body: WalletTopupRequest,
    admin: User = Depends(require_role("admin")),
    db: Session = Depends(get_db),
):
    amount = _parse_amount(body.amount)
    if amount > _MAX_TOPUP_AMOUNT:
        raise BusinessException(
            status.HTTP_422_UNPROCESSABLE_ENTITY,
            "TOPUP_AMOUNT_TOO_LARGE",
            "Số tiền cấp vượt mức tối đa 50.000.000 VNĐ mỗi lần.",
            details=[{"field": "amount", "issue": f"Số tiền cấp không được vượt quá {_MAX_TOPUP_AMOUNT} VNĐ."}],
        )

    target = db.query(User).filter(User.id == body.user_id).first()
    if not target:
        raise BusinessException(
            status.HTTP_404_NOT_FOUND, "RESOURCE_NOT_FOUND", f"Người dùng với ID {body.user_id} không tồn tại."
        )
    roles = set(target.role_names)
    if "admin" in roles or target.is_system or not roles.intersection({"customer", "owner"}):
        issue = (
            "Tài khoản admin không được nhận tiền cấp."
            if "admin" in roles
            else "Tài khoản người nhận không đủ điều kiện nhận tiền cấp."
        )
        raise BusinessException(
            status.HTTP_422_UNPROCESSABLE_ENTITY,
            "TOPUP_TARGET_INVALID",
            "Chỉ được cấp tiền cho khách hàng và chủ sân.",
            details=[{"field": "user_id", "issue": issue}],
        )
    wallet = get_wallet_by_user(db, target.id)

    try:
        tx = transfer(db, type="TOPUP", amount=amount, to_wallet_id=wallet.id, created_by=admin.id)
        db.commit()
    except Exception:
        db.rollback()
        raise

    return {
        "success": True,
        "message": "Nạp tiền vào ví người dùng thành công.",
        "data": {
            "user_id": target.id,
            "granted_amount": amount,
            "new_balance": tx.balance_after,
            "transaction_type": "TOPUP",
        },
    }


# ==============================================================================
# 5.4 Admin tra cứu danh sách người dùng
# ==============================================================================
@router.get("/admin/users", summary="Admin tra cứu danh sách người dùng")
def admin_list_users(
    search: Optional[str] = Query(None, description="Tên, email hoặc số điện thoại (khớp tương đối)"),
    page: int = Query(1, ge=1),
    limit: int = Query(10, ge=1, le=100),
    admin: User = Depends(require_role("admin")),
    db: Session = Depends(get_db),
):
    query = (
        db.query(User, Wallet.balance)
        .outerjoin(Wallet, Wallet.user_id == User.id)
        .filter(User.is_system == False)  # noqa: E712 — không liệt kê tài khoản hệ thống
    )
    keyword = (search or "").strip()
    if keyword:
        # Escape ký tự đại diện để "%" / "_" người dùng gõ được hiểu theo nghĩa đen
        escaped = keyword.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")
        pattern = f"%{escaped}%"
        query = query.filter(
            or_(
                User.name.like(pattern, escape="\\"),
                User.email.like(pattern, escape="\\"),
                User.phone.like(pattern, escape="\\"),
            )
        )

    total = query.count()
    rows = query.order_by(User.id.asc()).offset((page - 1) * limit).limit(limit).all()
    return {
        "success": True,
        "message": "Lấy danh sách người dùng thành công.",
        "data": [
            {
                "id": u.id,
                "name": u.name,
                "email": u.email,
                "phone": u.phone,
                "roles": [r.name.lower() for r in u.roles],
                "balance": balance or 0,
            }
            for u, balance in rows
        ],
        "meta": {
            "page": page,
            "limit": limit,
            "total": total,
            "total_pages": math.ceil(total / limit) if total > 0 else 0,
        },
    }


def _vietnam_time_as_utc(day: date, local_time: time) -> datetime:
    # created_at trong sổ cái lưu UTC dưới dạng DATETIME không kèm múi giờ.
    return datetime.combine(day, local_time, tzinfo=VN_TZ).astimezone(timezone.utc).replace(tzinfo=None)


def _format_utc_timestamp(value: datetime) -> str:
    return value.strftime("%Y-%m-%dT%H:%M:%SZ")


def _validate_date_format(value: str) -> str:
    if not isinstance(value, str) or not re.fullmatch(r"[0-9]{4}-[0-9]{2}-[0-9]{2}", value):
        raise ValueError("Ngày phải có định dạng YYYY-MM-DD.")
    return value


_CalendarDate = Annotated[date, BeforeValidator(_validate_date_format)]


# ==============================================================================
# 5.5 Admin tra cứu toàn bộ giao dịch ví
# ==============================================================================
@router.get("/admin/transactions", summary="Admin tra cứu toàn bộ giao dịch ví")
def admin_list_transactions(
    user_id: Optional[int] = Query(None, ge=1),
    transaction_type: Optional[TxType] = Query(None, alias="type"),
    from_date: Optional[_CalendarDate] = Query(None, description="Ngày bắt đầu theo giờ Việt Nam (YYYY-MM-DD)"),
    to_date: Optional[_CalendarDate] = Query(None, description="Ngày kết thúc theo giờ Việt Nam (YYYY-MM-DD)"),
    page: int = Query(1, ge=1),
    limit: int = Query(10, ge=1, le=100),
    admin: User = Depends(require_role("admin")),
    db: Session = Depends(get_db),
):
    if from_date is not None and to_date is not None and from_date > to_date:
        raise BusinessException(status.HTTP_400_BAD_REQUEST, "INVALID_REQUEST", "from_date không được sau to_date.")

    tx = WalletTransaction
    # balance_after thuộc ví nguồn với DEPOSIT và ví đích với các loại còn lại.
    wallet_id = case((tx.type == "DEPOSIT", tx.from_wallet_id), else_=tx.to_wallet_id)
    query = (
        db.query(tx, User.id.label("user_id"), User.name.label("user_name"))
        .join(Wallet, Wallet.id == wallet_id)
        .join(User, User.id == Wallet.user_id)
    )
    if user_id is not None:
        query = query.filter(User.id == user_id)
    if transaction_type is not None:
        query = query.filter(tx.type == transaction_type)
    if from_date is not None and from_date > date.min:
        query = query.filter(tx.created_at >= _vietnam_time_as_utc(from_date, time.min))
    if to_date is not None:
        query = query.filter(tx.created_at <= _vietnam_time_as_utc(to_date, time.max))

    total = query.count()
    rows = query.order_by(tx.created_at.desc(), tx.id.desc()).offset((page - 1) * limit).limit(limit).all()
    return {
        "success": True,
        "message": "Lấy danh sách giao dịch thành công.",
        "data": [
            {
                "id": transaction.id,
                "user_id": owner_id,
                "user_name": owner_name,
                "type": transaction.type,
                "amount": transaction.amount,
                "balance_after": transaction.balance_after,
                "related_booking_id": transaction.related_booking_id,
                "created_by": transaction.created_by,
                "created_at": _format_utc_timestamp(transaction.created_at),
            }
            for transaction, owner_id, owner_name in rows
        ],
        "meta": {
            "page": page,
            "limit": limit,
            "total": total,
            "total_pages": math.ceil(total / limit),
        },
    }
