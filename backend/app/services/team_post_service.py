# pyright: reportAttributeAccessIssue=false
from datetime import datetime
from typing import Optional

from sqlalchemy.orm import Session

from app.core.booking_time import VN_TZ
from app.models.booking import Booking
from app.models.team_post import TeamPost, TeamPostApplication


def _reject_pending_applications(db: Session, post_ids: list[int]) -> None:
    db.query(TeamPostApplication).filter(
        TeamPostApplication.post_id.in_(post_ids),
        TeamPostApplication.status == "PENDING",
    ).update({TeamPostApplication.status: "REJECTED"}, synchronize_session=False)


def cancel_open_post_for_booking(db: Session, booking_id: int) -> None:
    """
    Bước 3b của 4.2: đơn bị hủy thì bài OPEN thành CANCELLED, đơn ứng tuyển PENDING thành REJECTED.
    Không commit: chạy trong transaction hủy đơn, sau khi đã khóa đơn (thứ tự khóa: đơn, bài, ví).
    """
    # Chỉ lọc theo booking_id để CSDL khóa qua index của đơn, không khóa lan sang bài OPEN của đơn khác.
    posts = (
        db.query(TeamPost)
        .filter(TeamPost.booking_id == booking_id)
        .with_for_update()
        .populate_existing()
        .all()
    )
    open_posts = [post for post in posts if post.status == "OPEN"]
    if not open_posts:
        return

    for post in open_posts:
        post.status = "CANCELLED"
    _reject_pending_applications(db, [post.id for post in open_posts])
    db.flush()


def close_started_posts(db: Session, now: Optional[datetime] = None) -> int:
    """
    Tác vụ nền: bài OPEN của đơn đã đến giờ chơi thành CLOSED, đơn ứng tuyển PENDING thành REJECTED.
    `now` là giờ VN không kèm múi giờ, cùng quy ước với bookings.start_at. Trả về số bài vừa đóng.
    """
    if now is None:
        now = datetime.now(VN_TZ).replace(tzinfo=None)
    candidate_ids = [
        row.id
        for row in db.query(TeamPost.id)
        .join(Booking, Booking.id == TeamPost.booking_id)
        .filter(TeamPost.status == "OPEN", Booking.start_at <= now)
    ]
    # Đóng transaction chỉ đọc để transaction ghi bắt đầu bằng lệnh khóa.
    db.rollback()
    if not candidate_ids:
        return 0

    try:
        # Chỉ khóa bài (không join đơn) để không khóa ngược thứ tự đơn, bài. start_at của đơn không đổi.
        posts = (
            db.query(TeamPost)
            .filter(TeamPost.id.in_(candidate_ids))
            .order_by(TeamPost.id)
            .with_for_update()
            .populate_existing()
            .all()
        )
        # Bài có thể vừa được duyệt đủ người trong lúc chờ khóa.
        open_posts = [post for post in posts if post.status == "OPEN"]
        for post in open_posts:
            post.status = "CLOSED"
        closed = len(open_posts)
        if open_posts:
            _reject_pending_applications(db, [post.id for post in open_posts])
        db.commit()
    except Exception:
        db.rollback()
        raise
    return closed
