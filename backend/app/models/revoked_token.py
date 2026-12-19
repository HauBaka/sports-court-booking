from sqlalchemy import Column, DateTime, String
from sqlalchemy.dialects.mysql import DATETIME

from app.core.database import Base


class RevokedToken(Base):
    __tablename__ = "revoked_tokens"
    __table_args__ = {"mysql_collate": "utf8mb4_unicode_ci", "mariadb_collate": "utf8mb4_unicode_ci"}

    jti = Column(String(64), primary_key=True)
    # Bằng exp của token: qua mốc này token tự hết hạn nên dòng không còn cần.
    expires_at = Column(DateTime().with_variant(DATETIME(fsp=6), "mysql", "mariadb"), nullable=False, index=True)
