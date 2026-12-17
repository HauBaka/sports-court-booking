from datetime import datetime, timedelta, timezone
from math import ceil

from fastapi import status
from sqlalchemy import delete, select
from sqlalchemy.dialects.mysql import insert as mysql_insert
from sqlalchemy.dialects.sqlite import insert as sqlite_insert
from sqlalchemy.orm import Session

from app.core.exceptions import BusinessException
from app.models.login_attempt import LoginAttempt

MAX_FAILURES = 5
ATTEMPT_WINDOW = timedelta(minutes=15)
LOCK_DURATION = timedelta(minutes=15)


def _utcnow() -> datetime:
    return datetime.now(timezone.utc).replace(tzinfo=None)


def begin_login_attempt(db: Session, email: str) -> LoginAttempt:
    """Khóa bộ đếm theo email đến khi kết thúc xác thực."""
    values = {"email": email, "failures": 0, "expires_at": _utcnow()}
    if db.get_bind().dialect.name == "sqlite":
        upsert = sqlite_insert(LoginAttempt).values(**values).on_conflict_do_nothing(index_elements=[LoginAttempt.email])
    else:
        upsert = mysql_insert(LoginAttempt).values(**values).on_duplicate_key_update(failures=LoginAttempt.failures)
    # Upsert lấy khóa ngay cả khi hai request cùng tạo bộ đếm lần đầu.
    db.execute(upsert)
    attempt = db.execute(select(LoginAttempt).where(LoginAttempt.email == email).with_for_update()).scalar_one()

    now = _utcnow()
    if attempt.expires_at <= now:
        attempt.failures = 0
        attempt.expires_at = now + ATTEMPT_WINDOW
    elif attempt.failures >= MAX_FAILURES:
        retry_after = ceil((attempt.expires_at - now).total_seconds())
        raise BusinessException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            code="AUTH_LOGIN_TOO_MANY_ATTEMPTS",
            message="Bạn đã nhập sai quá nhiều lần. Vui lòng thử lại sau.",
            details={"retry_after_seconds": retry_after},
            headers={"Retry-After": str(retry_after)},
        )
    return attempt


def record_login_failure(db: Session, attempt: LoginAttempt) -> None:
    attempt.failures += 1
    if attempt.failures == MAX_FAILURES:
        attempt.expires_at = _utcnow() + LOCK_DURATION
    db.commit()


def clear_login_attempts(db: Session, email: str) -> None:
    """Xóa bộ đếm trong transaction của nơi gọi."""
    db.execute(delete(LoginAttempt).where(LoginAttempt.email == email))


def purge_expired_login_attempts(db: Session) -> None:
    db.execute(delete(LoginAttempt).where(LoginAttempt.expires_at <= _utcnow()))
