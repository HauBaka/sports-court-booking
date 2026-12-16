import math

from fastapi import APIRouter, Depends, Query, status
from fastapi.responses import JSONResponse
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.api.deps import get_db, require_role
from app.core.exceptions import BusinessException
from app.models.booking import Booking
from app.models.facility import Court, Facility
from app.models.review import Review
from app.models.user import User
from app.schemas.review import ReviewCreateIn, is_valid_rating
from app.services.review_service import format_review, format_utc

router = APIRouter()


def _is_duplicate_review(exc: IntegrityError) -> bool:
    """Chỉ lỗi trùng uq_reviews_booking mới là đánh giá trùng.
    MariaDB: "Duplicate entry '6' for key 'uq_reviews_booking'". SQLite: "UNIQUE constraint failed: reviews.booking_id"."""
    message = str(exc.orig)
    return "uq_reviews_booking" in message or "UNIQUE constraint failed: reviews.booking_id" in message


# ==============================================================================
# 3.8 Tạo đánh giá cho đơn đã hoàn tất
# ==============================================================================
@router.post("/bookings/{id}/review", status_code=status.HTTP_201_CREATED, summary="Tạo đánh giá cho đơn đã hoàn tất")
def create_review(
    id: int,
    body: ReviewCreateIn,
    current_user: User = Depends(require_role("customer", "owner")),
    db: Session = Depends(get_db),
):
    if not is_valid_rating(body.rating):
        raise BusinessException(
            status.HTTP_422_UNPROCESSABLE_ENTITY,
            "RATING_INVALID",
            "Điểm đánh giá phải là số nguyên từ 1 đến 5.",
            details=[{"field": "rating", "issue": "Phải là số nguyên JSON từ 1 đến 5."}],
        )

    booking = db.query(Booking).filter(Booking.id == id).first()
    if booking is None:
        raise BusinessException(status.HTTP_404_NOT_FOUND, "BOOKING_NOT_FOUND", "Không tìm thấy đơn đặt sân.")
    # Chỉ người đặt đơn được đánh giá: chủ sân đặt ở cơ sở khác vẫn đánh giá được đơn của mình,
    # nhưng chủ cơ sở không đánh giá thay đơn của khách.
    if booking.user_id != current_user.id:
        raise BusinessException(status.HTTP_403_FORBIDDEN, "AUTH_FORBIDDEN", "Bạn không có quyền đánh giá đơn đặt sân này.")
    if booking.status != "COMPLETED":
        raise BusinessException(
            status.HTTP_400_BAD_REQUEST, "BOOKING_NOT_COMPLETED", "Chỉ đơn đã hoàn tất mới được đánh giá."
        )

    # Không kiểm tra trước rồi mới chèn: UNIQUE (booking_id) là chốt duy nhất, kể cả khi hai yêu cầu gọi đồng thời.
    review = Review(booking_id=booking.id, rating=body.rating, comment=body.comment)
    db.add(review)
    try:
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        if _is_duplicate_review(exc):
            raise BusinessException(
                status.HTTP_409_CONFLICT, "REVIEW_ALREADY_EXISTS", "Đơn đặt sân này đã được đánh giá."
            )
        raise  # lỗi ràng buộc khác: để cơ chế xử lý lỗi chung lo
    db.refresh(review)

    return JSONResponse(
        status_code=status.HTTP_201_CREATED,
        content={
            "success": True,
            "message": "Gửi đánh giá thành công.",
            "data": {"booking_id": review.booking_id, **format_review(review)},
        },
    )


# ==============================================================================
# 2.14 Xem danh sách đánh giá của cơ sở (Public)
# ==============================================================================
@router.get("/facilities/{id}/reviews", summary="Xem danh sách đánh giá của cơ sở")
def list_facility_reviews(
    id: int,
    page: int = Query(1, ge=1, description="Trang hiện tại (1-indexed)"),
    limit: int = Query(10, ge=1, le=100, description="Số lượng trên một trang"),
    db: Session = Depends(get_db),
):
    # Cùng quy tắc với 2.2 và 2.4: cơ sở ngưng hoạt động coi như không tồn tại
    if not db.query(Facility.id).filter(Facility.id == id, Facility.is_active == True).first():
        raise BusinessException(
            status.HTTP_404_NOT_FOUND,
            "FACILITY_NOT_FOUND",
            f"Cơ sở thể thao với ID {id} không tồn tại hoặc đã ngưng hoạt động.",
        )

    # Mọi sân con của cơ sở, kể cả sân đã ngưng hoạt động
    query = (
        db.query(Review, User.name)
        .join(Booking, Booking.id == Review.booking_id)
        .join(Court, Court.id == Booking.court_id)
        .join(User, User.id == Booking.user_id)
        .filter(Court.facility_id == id)
    )
    total = query.count()
    rows = (
        query.order_by(Review.created_at.desc(), Review.id.desc())
        .offset((page - 1) * limit)
        .limit(limit)
        .all()
    )

    return {
        "success": True,
        "message": "Lấy danh sách đánh giá thành công.",
        "data": [
            {
                "id": review.id,
                "rating": review.rating,
                "comment": review.comment,
                "created_at": format_utc(review.created_at),
                "reviewer_name": reviewer_name,
            }
            for review, reviewer_name in rows
        ],
        "meta": {"page": page, "limit": limit, "total": total, "total_pages": math.ceil(total / limit)},
    }
