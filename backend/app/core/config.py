from typing import Optional
from pydantic import computed_field, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict
from sqlalchemy import URL


_DEFAULT_JWT_SECRET = "your_jwt_secret_key_change_in_production"


class Settings(BaseSettings):
    PROJECT_NAME: str = "Sports Court Booking API"
    API_V1_STR: str = "/api/v1"
    ENVIRONMENT: str = "development"
    DEBUG: bool = True

    # Database settings
    DB_HOST: str = "127.0.0.1"
    DB_PORT: int = 3306
    DB_USER: str = "root"
    DB_PASSWORD: str = "secret"
    DB_NAME: str = "sports_court_booking"
    
    # Custom DATABASE_URL override if provided
    CUSTOM_DATABASE_URL: Optional[str] = None

    # Security & Authentication settings
    JWT_SECRET: str = _DEFAULT_JWT_SECRET
    JWT_ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 60
    BCRYPT_ROUNDS: int = 12

    # Email (Brevo). EMAIL_BACKEND=console chỉ ghi ra log, dùng ở máy cá nhân và CI.
    EMAIL_BACKEND: str = "console"  # "console" | "brevo"
    BREVO_API_KEY: Optional[str] = None
    EMAIL_FROM: str = "no-reply@example.com"
    EMAIL_FROM_NAME: str = "Sports Court Booking"

    # Cloudflare R2 (S3-compatible) lưu ảnh. Không có giá trị mặc định thật:
    # thiếu một biến thì endpoint upload trả 503 IMAGE_STORAGE_UNAVAILABLE, server vẫn khởi động.
    R2_ACCESS_KEY_ID: Optional[str] = None
    R2_SECRET_ACCESS_KEY: Optional[str] = None
    R2_ENDPOINT_URL: Optional[str] = None
    R2_BUCKET: Optional[str] = None
    R2_PUBLIC_URL: Optional[str] = None  # Tên miền công khai của bucket, ví dụ https://media.example.com

    # Thư mục bản build frontend. Có giá trị thì backend phục vụ luôn frontend ở "/"
    FRONTEND_DIST: Optional[str] = None

    @model_validator(mode="after")
    def validate_production_jwt_secret(self) -> "Settings":
        if self.ENVIRONMENT.strip().lower() == "production":
            secret = self.JWT_SECRET.strip()
            if secret == _DEFAULT_JWT_SECRET or len(secret) < 32:
                raise ValueError(
                    "Production yêu cầu JWT_SECRET riêng, dài ít nhất 32 ký tự "
                    "sau khi bỏ khoảng trắng ở hai đầu."
                )
        return self

    @computed_field  # type: ignore[prop-decorator]
    @property
    def DATABASE_URL(self) -> str:
        if self.CUSTOM_DATABASE_URL:
            return self.CUSTOM_DATABASE_URL
        return URL.create(
            drivername="mysql+pymysql",
            username=self.DB_USER,
            password=self.DB_PASSWORD,
            host=self.DB_HOST,
            port=self.DB_PORT,
            database=self.DB_NAME,
            query={"charset": "utf8mb4"},
        ).render_as_string(hide_password=False)

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        case_sensitive=True,
        extra="ignore",
        hide_input_in_errors=True,
    )


settings = Settings()
