from datetime import datetime
from typing import Dict, Iterable, Optional, Tuple

from sqlalchemy import func
from sqlalchemy.orm import Session

from app.models.booking import Booking
from app.models.facility import Court
from app.models.review import Review

ReviewStats = Tuple[Optional[float], int]


def format_utc(value: datetime) -> str:
    return value.strftime("%Y-%m-%dT%H:%M:%SZ")


def format_review(review: Review) -> dict:
    """Dạng review gắn vào đơn (3.6) và trả về khi tạo (3.8, thêm booking_id ở nơi gọi)."""
    return {
        "id": review.id,
        "rating": review.rating,
        "comment": review.comment,
        "created_at": format_utc(review.created_at),
    }


def get_review_stats(db: Session, facility_ids: Iterable[int]) -> Dict[int, ReviewStats]:
    """
    avg_rating và review_count của nhiều cơ sở bằng một query GROUP BY (tránh N+1).
    ROUND(AVG(rating), 1) tính trong SQL: MariaDB AVG trên số nguyên trả DECIMAL nên làm tròn half-up chính xác.
    Cơ sở chưa có đánh giá không có trong kết quả: nơi gọi dùng mặc định (None, 0).
    """
    ids = list(set(facility_ids))
    if not ids:
        return {}
    rows = (
        db.query(
            Court.facility_id,
            func.round(func.avg(Review.rating), 1),
            func.count(Review.id),
        )
        .join(Booking, Booking.id == Review.booking_id)
        .join(Court, Court.id == Booking.court_id)
        .filter(Court.facility_id.in_(ids))
        .group_by(Court.facility_id)
        .all()
    )
    return {fid: (float(avg) if avg is not None else None, int(count)) for fid, avg, count in rows}


EMPTY_STATS: ReviewStats = (None, 0)
