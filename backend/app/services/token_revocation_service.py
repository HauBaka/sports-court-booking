from datetime import datetime, timezone

from sqlalchemy import delete
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.models.revoked_token import RevokedToken


def _utcnow() -> datetime:
    return datetime.now(timezone.utc).replace(tzinfo=None)


def is_token_revoked(db: Session, jti: str) -> bool:
    return db.get(RevokedToken, jti) is not None


def revoke_token(db: Session, jti: str, expires_at: datetime) -> None:
    """Ghi jti vào danh sách thu hồi và commit. Gọi lại với cùng jti là không có tác dụng thêm."""
    if expires_at.tzinfo is not None:
        expires_at = expires_at.astimezone(timezone.utc).replace(tzinfo=None)
    if is_token_revoked(db, jti):
        return
    try:
        db.add(RevokedToken(jti=jti, expires_at=expires_at))
        db.commit()
    except IntegrityError:
        # Hai request đăng xuất cùng token chạy song song: dòng đã có nghĩa là token đã bị thu hồi.
        db.rollback()


def purge_expired_revoked_tokens(db: Session) -> None:
    db.execute(delete(RevokedToken).where(RevokedToken.expires_at <= _utcnow()))
