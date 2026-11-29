from datetime import datetime, timezone

from sqlalchemy import BigInteger, Column, DateTime, ForeignKey, Integer, String, Text, UniqueConstraint

from app.core.database import Base


def _utc_now() -> datetime:
    return datetime.now(timezone.utc).replace(tzinfo=None)


class TeamPost(Base):
    __tablename__ = "team_posts"

    id = Column(BigInteger, primary_key=True, autoincrement=True)
    user_id = Column(BigInteger, ForeignKey("users.id"), nullable=False)
    booking_id = Column(BigInteger, ForeignKey("bookings.id"), nullable=False)
    title = Column(String(500), nullable=False)
    players_needed = Column(Integer, nullable=False)
    status = Column(String(20), default="OPEN", nullable=False)  # OPEN, CLOSED, CANCELLED
    created_at = Column(DateTime, default=_utc_now, nullable=False)  # lưu UTC

    def __repr__(self) -> str:
        return f"<TeamPost id={self.id} booking_id={self.booking_id} status={self.status}>"


class TeamPostApplication(Base):
    __tablename__ = "team_post_applications"
    __table_args__ = (UniqueConstraint("post_id", "user_id", name="uq_tpa_post_user"),)

    id = Column(BigInteger, primary_key=True, autoincrement=True)
    post_id = Column(BigInteger, ForeignKey("team_posts.id"), nullable=False)
    user_id = Column(BigInteger, ForeignKey("users.id"), nullable=False)
    status = Column(String(20), default="PENDING", nullable=False)  # PENDING, ACCEPTED, REJECTED
    message = Column(Text, nullable=True)
    created_at = Column(DateTime, default=_utc_now, nullable=False)  # lưu UTC

    def __repr__(self) -> str:
        return f"<TeamPostApplication id={self.id} post_id={self.post_id} status={self.status}>"
