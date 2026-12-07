# pyright: reportAttributeAccessIssue=false, reportArgumentType=false
"""
Ghép đội, mục 6.1 đến 6.5 trong docs/api-endpoints.md.

Thứ tự khóa: đơn đặt sân, bài đăng, đơn ứng tuyển (luồng hủy đơn 4.2 theo cùng thứ tự).
Các API ghi gọi db.rollback() trước lệnh khóa đầu tiên: bước xác thực đã đọc CSDL nên transaction đang mở,
ở REPEATABLE READ các lệnh đọc thường sau khi chờ khóa sẽ vẫn thấy dữ liệu cũ (vd. đếm thiếu người đã duyệt).
"""
import math
from datetime import datetime, timezone
from typing import Optional

from fastapi import APIRouter, Depends, Query, status
from fastapi.security import HTTPAuthorizationCredentials
from sqlalchemy import func
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.api.deps import get_current_user, get_db, require_role, security_bearer
from app.core.booking_time import VN_TZ, booking_time_to_utc
from app.core.exceptions import BusinessException
from app.models.booking import Booking
from app.models.facility import Court, Facility
from app.models.team_post import TeamPost, TeamPostApplication
from app.models.user import User
from app.schemas.team_post import (
    TeamPostApplicationCreateIn,
    TeamPostApplicationReviewIn,
    TeamPostCreateIn,
    TeamPostStatus,
)

router = APIRouter()


def now_vn() -> datetime:
    """Thời gian hiện tại theo giờ Việt Nam (UTC+7)."""
    return datetime.now(VN_TZ)


def _utc_now() -> datetime:
    return datetime.now(timezone.utc).replace(tzinfo=None)


def _format_utc(value: datetime) -> str:
    return value.strftime("%Y-%m-%dT%H:%M:%SZ")


def _pagination(page: int, limit: int, total: int) -> dict:
    return {"page": page, "limit": limit, "total": total, "total_pages": math.ceil(total / limit)}


def _get_post(db: Session, post_id: int, *, for_update: bool = False) -> TeamPost:
    query = db.query(TeamPost).filter(TeamPost.id == post_id)
    if for_update:
        query = query.with_for_update().populate_existing()
    post = query.first()
    if post is None:
        raise BusinessException(status.HTTP_404_NOT_FOUND, "TEAM_POST_NOT_FOUND", "Không tìm thấy bài đăng ghép đội.")
    return post


def _require_author(post: TeamPost, user_id: int) -> None:
    if post.user_id != user_id:
        raise BusinessException(
            status.HTTP_403_FORBIDDEN, "AUTH_FORBIDDEN", "Chỉ người đăng bài mới được thực hiện thao tác này."
        )


def _require_open(db: Session, post: TeamPost) -> None:
    """Bài còn nhận người khi status là OPEN và chưa đến giờ chơi. Gọi sau khi đã khóa bài."""
    # Đọc thường, không khóa đơn: thứ tự khóa là đơn trước, bài sau.
    start_at = db.query(Booking.start_at).filter(Booking.id == post.booking_id).scalar()
    # Tác vụ nền chạy theo chu kỳ nên bài đã đến giờ chơi vẫn có thể đang mang status OPEN.
    if post.status != "OPEN" or start_at <= now_vn().replace(tzinfo=None):
        raise BusinessException(status.HTTP_400_BAD_REQUEST, "TEAM_POST_CLOSED", "Bài đăng không còn nhận người.")


def _application_exists_error() -> BusinessException:
    return BusinessException(
        status.HTTP_409_CONFLICT,
        "APPLICATION_ALREADY_EXISTS",
        "Bạn đã có đơn ứng tuyển đang chờ duyệt hoặc đã được chấp thuận cho bài này.",
    )


# ==============================================================================
# 6.1 Xem danh sách bài đăng tìm đồng đội (public, mine=true cần đăng nhập)
# ==============================================================================
@router.get("/team-posts", summary="Xem danh sách bài đăng tìm đồng đội")
def list_team_posts(
    post_status: TeamPostStatus = Query("OPEN", alias="status"),
    mine: bool = Query(False),
    page: int = Query(1, ge=1),
    limit: int = Query(10, ge=1, le=100),
    credentials: Optional[HTTPAuthorizationCredentials] = Depends(security_bearer),
    db: Session = Depends(get_db),
):
    query = (
        db.query(
            TeamPost,
            User.name.label("author_name"),
            Facility.name.label("facility_name"),
            Court.name.label("court_name"),
            Booking.play_date,
            Booking.start_at,
        )
        .join(User, User.id == TeamPost.user_id)
        .join(Booking, Booking.id == TeamPost.booking_id)
        .join(Court, Court.id == Booking.court_id)
        .join(Facility, Facility.id == Court.facility_id)
        .filter(TeamPost.status == post_status)
    )
    # Danh sách chung không đọc token, chỉ mine=true mới bắt buộc đăng nhập.
    if mine:
        query = query.filter(TeamPost.user_id == get_current_user(credentials, db).id)

    total = query.count()
    rows = (
        query.order_by(TeamPost.created_at.desc(), TeamPost.id.desc())
        .offset((page - 1) * limit)
        .limit(limit)
        .all()
    )
    accepted_counts = dict(
        db.query(TeamPostApplication.post_id, func.count(TeamPostApplication.id))
        .filter(
            TeamPostApplication.post_id.in_([row.TeamPost.id for row in rows]),
            TeamPostApplication.status == "ACCEPTED",
        )
        .group_by(TeamPostApplication.post_id)
        .all()
    )

    return {
        "success": True,
        "message": "Lấy danh sách bài đăng ghép trận thành công.",
        "data": [
            {
                "id": row.TeamPost.id,
                "user_id": row.TeamPost.user_id,
                "author_name": row.author_name,
                "booking_id": row.TeamPost.booking_id,
                "facility_name": row.facility_name,
                "court_name": row.court_name,
                "play_date": row.play_date.strftime("%Y-%m-%d"),
                "start_at": _format_utc(booking_time_to_utc(row.start_at)),
                "title": row.TeamPost.title,
                "players_needed": row.TeamPost.players_needed,
                "accepted_count": accepted_counts.get(row.TeamPost.id, 0),
                "status": row.TeamPost.status,
                "created_at": _format_utc(row.TeamPost.created_at),
            }
            for row in rows
        ],
        "meta": _pagination(page, limit, total),
    }


# ==============================================================================
# 6.2 Tạo bài đăng tìm đồng đội
# ==============================================================================
@router.post("/team-posts", status_code=status.HTTP_201_CREATED, summary="Tạo bài đăng tìm đồng đội")
def create_team_post(
    body: TeamPostCreateIn,
    current_user: User = Depends(require_role("customer", "owner")),
    db: Session = Depends(get_db),
):
    user_id = current_user.id
    db.rollback()
    try:
        # Khóa đơn: hai request tạo bài cho cùng đơn, hoặc tạo bài trong lúc hủy đơn, phải chạy lần lượt.
        booking = db.query(Booking).filter(Booking.id == body.booking_id).with_for_update().populate_existing().first()
        if booking is None:
            raise BusinessException(status.HTTP_404_NOT_FOUND, "BOOKING_NOT_FOUND", "Không tìm thấy đơn đặt sân.")
        if booking.user_id != user_id:
            raise BusinessException(
                status.HTTP_403_FORBIDDEN, "AUTH_FORBIDDEN", "Bạn không có quyền đăng bài cho đơn đặt sân này."
            )
        if booking.status != "DEPOSITED":
            raise BusinessException(
                status.HTTP_400_BAD_REQUEST,
                "BOOKING_NOT_DEPOSITED",
                "Chỉ đơn đã thanh toán cọc mới được đăng bài tìm đồng đội.",
            )
        # start_at lưu giờ VN. Lấy giờ sau khi có khóa.
        if booking.start_at <= now_vn().replace(tzinfo=None):
            raise BusinessException(
                status.HTTP_400_BAD_REQUEST,
                "INVALID_BOOKING_TIME",
                "Đã đến hoặc đã qua giờ chơi, không thể đăng bài tìm đồng đội.",
            )
        open_post = db.query(TeamPost.id).filter(TeamPost.booking_id == booking.id, TeamPost.status == "OPEN").first()
        if open_post:
            raise BusinessException(
                status.HTTP_409_CONFLICT,
                "TEAM_POST_ALREADY_EXISTS",
                "Đơn đặt sân này đã có bài đăng ghép đội đang mở.",
            )

        post = TeamPost(
            user_id=user_id,
            booking_id=booking.id,
            title=body.title,
            players_needed=body.players_needed,
            status="OPEN",
        )
        db.add(post)
        db.flush()
        data = {
            "id": post.id,
            "user_id": user_id,
            "booking_id": post.booking_id,
            "title": post.title,
            "players_needed": post.players_needed,
            "status": post.status,
        }
        db.commit()
    except Exception:
        db.rollback()
        raise

    return {"success": True, "message": "Đăng bài tìm đồng đội thành công.", "data": data}


# ==============================================================================
# 6.3 Đăng ký ứng tuyển tham gia ghép đội
# ==============================================================================
@router.post(
    "/team-posts/{id}/applications",
    status_code=status.HTTP_201_CREATED,
    summary="Ứng tuyển tham gia ghép đội",
)
def apply_to_team_post(
    id: int,
    body: TeamPostApplicationCreateIn,
    current_user: User = Depends(require_role("customer", "owner")),
    db: Session = Depends(get_db),
):
    user_id = current_user.id
    db.rollback()
    try:
        post = _get_post(db, id, for_update=True)
        _require_open(db, post)
        if post.user_id == user_id:
            raise BusinessException(
                status.HTTP_400_BAD_REQUEST,
                "CANNOT_APPLY_OWN_POST",
                "Bạn không thể ứng tuyển vào bài đăng của chính mình.",
            )

        application = (
            db.query(TeamPostApplication)
            .filter(TeamPostApplication.post_id == id, TeamPostApplication.user_id == user_id)
            .first()
        )
        if application is None:
            application = TeamPostApplication(post_id=id, user_id=user_id)
            db.add(application)
        elif application.status != "REJECTED":
            raise _application_exists_error()
        # Đơn bị từ chối trước đó được dùng lại vì mỗi người chỉ có một bản ghi cho mỗi bài.
        application.status = "PENDING"
        application.message = body.message
        application.created_at = _utc_now()
        db.flush()
        data = {
            "id": application.id,
            "post_id": id,
            "user_id": user_id,
            "status": application.status,
            "message": application.message,
        }
        db.commit()
    except IntegrityError:
        db.rollback()
        raise _application_exists_error()
    except Exception:
        db.rollback()
        raise

    return {
        "success": True,
        "message": "Gửi yêu cầu tham gia thành công. Vui lòng chờ chủ bài đăng phê duyệt.",
        "data": data,
    }


# ==============================================================================
# 6.4 Phê duyệt ứng viên tham gia ghép đội
# ==============================================================================
@router.patch("/team-posts/{id}/applications/{app_id}", summary="Duyệt hoặc từ chối ứng viên")
def review_team_post_application(
    id: int,
    app_id: int,
    body: TeamPostApplicationReviewIn,
    current_user: User = Depends(require_role("customer", "owner")),
    db: Session = Depends(get_db),
):
    user_id = current_user.id
    db.rollback()
    try:
        # Khóa bài trước: các lượt duyệt cùng bài chạy lần lượt nên không vượt players_needed.
        post = _get_post(db, id, for_update=True)
        _require_author(post, user_id)
        _require_open(db, post)

        application = (
            db.query(TeamPostApplication)
            .filter(TeamPostApplication.id == app_id, TeamPostApplication.post_id == id)
            .with_for_update()
            .populate_existing()
            .first()
        )
        if application is None:
            raise BusinessException(
                status.HTTP_404_NOT_FOUND, "APPLICATION_NOT_FOUND", "Không tìm thấy đơn ứng tuyển trong bài đăng này."
            )
        if application.status != "PENDING":
            raise BusinessException(
                status.HTTP_400_BAD_REQUEST, "APPLICATION_NOT_PENDING", "Đơn ứng tuyển không còn ở trạng thái chờ duyệt."
            )

        application.status = body.status
        db.flush()
        if body.status == "ACCEPTED":
            accepted_count = (
                db.query(func.count(TeamPostApplication.id))
                .filter(TeamPostApplication.post_id == id, TeamPostApplication.status == "ACCEPTED")
                .scalar()
            )
            if accepted_count >= post.players_needed:
                post.status = "CLOSED"
                db.query(TeamPostApplication).filter(
                    TeamPostApplication.post_id == id, TeamPostApplication.status == "PENDING"
                ).update({TeamPostApplication.status: "REJECTED"}, synchronize_session=False)

        data = {"id": app_id, "post_id": id, "user_id": application.user_id, "status": body.status}
        db.commit()
    except Exception:
        db.rollback()
        raise

    return {"success": True, "message": "Cập nhật trạng thái ứng viên thành công.", "data": data}


# ==============================================================================
# 6.5 Xem danh sách ứng viên của bài đăng (chỉ chủ bài)
# ==============================================================================
@router.get("/team-posts/{id}/applications", summary="Xem danh sách ứng viên của bài đăng")
def list_team_post_applications(
    id: int,
    page: int = Query(1, ge=1),
    limit: int = Query(10, ge=1, le=100),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    _require_author(_get_post(db, id), current_user.id)

    query = (
        db.query(TeamPostApplication, User.name.label("name"))
        .join(User, User.id == TeamPostApplication.user_id)
        .filter(TeamPostApplication.post_id == id)
    )
    total = query.count()
    rows = (
        query.order_by(TeamPostApplication.created_at.desc(), TeamPostApplication.id.desc())
        .offset((page - 1) * limit)
        .limit(limit)
        .all()
    )

    return {
        "success": True,
        "message": "Lấy danh sách ứng viên thành công.",
        "data": [
            {
                "id": row.TeamPostApplication.id,
                "user_id": row.TeamPostApplication.user_id,
                "name": row.name,
                "message": row.TeamPostApplication.message,
                "status": row.TeamPostApplication.status,
                "created_at": _format_utc(row.TeamPostApplication.created_at),
            }
            for row in rows
        ],
        "meta": _pagination(page, limit, total),
    }
