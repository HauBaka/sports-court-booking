from datetime import datetime, timezone

from sqlalchemy import BigInteger, CheckConstraint, Column, DateTime, ForeignKey, SmallInteger, Text, UniqueConstraint

from app.core.database import Base


def _utc_now() -> datetime:
    return datetime.now(timezone.utc).replace(tzinfo=None)


class Review(Base):
    """Map bảng reviews có sẵn (V1, created_at thêm ở V2 mục B7). Mỗi đơn tối đa một đánh giá."""

    __tablename__ = "reviews"
    __table_args__ = (
        UniqueConstraint("booking_id", name="uq_reviews_booking"),
        CheckConstraint("rating BETWEEN 1 AND 5", name="chk_reviews_rating"),
    )

    id = Column(BigInteger, primary_key=True, autoincrement=True)
    booking_id = Column(BigInteger, ForeignKey("bookings.id"), nullable=False)
    rating = Column(SmallInteger, nullable=False)
    comment = Column(Text, nullable=True)
    created_at = Column(DateTime, default=_utc_now, nullable=False)  # lưu UTC

    def __repr__(self) -> str:
        return f"<Review id={self.id} booking_id={self.booking_id} rating={self.rating}>"
