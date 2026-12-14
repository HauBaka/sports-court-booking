from sqlalchemy import Column, DateTime, Integer, String
from sqlalchemy.dialects.mysql import DATETIME

from app.core.database import Base


class LoginAttempt(Base):
    __tablename__ = "login_attempts"
    __table_args__ = {"mysql_collate": "utf8mb4_unicode_ci", "mariadb_collate": "utf8mb4_unicode_ci"}

    # Một số ký tự Unicode dài hơn sau khi chuyển sang chữ thường.
    email = Column(String(512), primary_key=True)
    failures = Column(Integer, nullable=False)
    expires_at = Column(DateTime().with_variant(DATETIME(fsp=6), "mysql", "mariadb"), nullable=False, index=True)
