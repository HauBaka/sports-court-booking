import asyncio
import logging
from typing import Any
from contextlib import asynccontextmanager
from pathlib import Path
from fastapi import FastAPI
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from starlette.exceptions import HTTPException as StarletteHTTPException
from app.core.body_limit import BodySizeLimitMiddleware
from app.core.rate_limiter import RateLimiter, check_ip_limit
from app.core.config import settings
from app.core.database import check_db_connection
from app.core.exceptions import error_response
from app.api.v1.router import api_router
from app.services.login_attempt_service import purge_expired_login_attempts
from app.services.token_revocation_service import purge_expired_revoked_tokens
from app.spa import mount_frontend

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s - %(name)s - %(levelname)s - %(message)s",
)
logger = logging.getLogger("sports-court-booking")


async def run_expire_holds_worker():
    """Dọn đơn giữ chỗ, bài ghép đội và bộ đếm đăng nhập và token thu hồi hết hạn mỗi 60 giây."""
    from app.core.database import SessionLocal

    logger.info("Khởi động tiến trình nền dọn dẹp giữ chỗ hết hạn (chu kỳ 60s)...")
    while True:
        try:
            await asyncio.sleep(60)
            from app.api.v1.endpoints.bookings import expire_holds_job
            with SessionLocal() as db:
                res = expire_holds_job(db)
                if res["total_expired_bookings_cancelled"] > 0:
                    logger.info(
                        f"Tiến trình nền đã dọn dẹp: {res['total_expired_bookings_cancelled']} đơn, "
                        f"{res['total_slots_released']} khung giờ."
                    )
        except asyncio.CancelledError:
            logger.info("Dừng tiến trình nền dọn dẹp giữ chỗ.")
            break
        except Exception as exc:
            logger.error(f"Lỗi trong tiến trình nền dọn dẹp giữ chỗ: {exc}")

        # Khối riêng để lỗi của tác vụ trên không làm bỏ qua tác vụ này.
        try:
            from app.services.team_post_service import close_started_posts
            with SessionLocal() as db:
                closed = close_started_posts(db)
                if closed > 0:
                    logger.info(f"Tiến trình nền đã đóng {closed} bài ghép đội đến giờ chơi.")
        except Exception as exc:
            logger.error(f"Lỗi trong tiến trình nền đóng bài ghép đội: {exc}")

        try:
            with SessionLocal.begin() as db:
                purge_expired_login_attempts(db)
        except Exception as exc:
            logger.error("Lỗi khi dọn bộ đếm đăng nhập hết hạn: %s", exc)

        try:
            with SessionLocal.begin() as db:
                purge_expired_revoked_tokens(db)
        except Exception as exc:
            logger.error("Lỗi khi dọn token đã thu hồi hết hạn: %s", exc)


@asynccontextmanager
async def lifespan(app: FastAPI):
    """Lifecycle events for FastAPI application."""
    logger.info(f"Starting {settings.PROJECT_NAME} [{settings.ENVIRONMENT}]...")
    db_status = check_db_connection()
    if db_status["status"] == "connected":
        logger.info("Successfully connected to MySQL database!")
    else:
        logger.warning(
            f"Could not connect to MySQL database on startup: {db_status['error']}. "
            "Backend will still run and retry connections on requests."
        )
    worker_task = asyncio.create_task(run_expire_holds_worker())
    app.state.rate_limiter.run_cleaners()
    yield
    worker_task.cancel()
    try:
        await worker_task
        await app.state.rate_limiter.stop_cleaners()
    except asyncio.CancelledError:
        pass
    logger.info("Shutting down application...")


app = FastAPI(
    title=settings.PROJECT_NAME,
    openapi_url=f"{settings.API_V1_STR}/openapi.json",
    docs_url="/docs",
    redoc_url="/redoc",
    lifespan=lifespan,
)

app.state.rate_limiter = RateLimiter(path_prefix=settings.API_V1_STR)
app.middleware("http")(check_ip_limit)

# Thêm trước CORS để CORS bọc ngoài, response 413 vẫn có header CORS cho trình duyệt đọc được
app.add_middleware(BodySizeLimitMiddleware, path_prefix=settings.API_V1_STR)

# CORS configuration
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],  # Adjust in production
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

@app.exception_handler(StarletteHTTPException)
async def http_exception_handler(request, exc: StarletteHTTPException):
    status_code = exc.status_code
    detail: Any = exc.detail
    if isinstance(detail, dict) and "code" in detail:
        code = detail["code"]
        message = detail.get("message", "")
        details = detail.get("details", None)
    else:
        message = str(detail) if detail else "Có lỗi xảy ra."
        details = None
        lower_msg = message.lower()
        if status_code == 401:
            if "hết hạn" in lower_msg or "expired" in lower_msg:
                code = "AUTH_TOKEN_EXPIRED"
            elif "không hợp lệ" in lower_msg or "chữ ký" in lower_msg:
                code = "AUTH_TOKEN_INVALID"
            elif "mật khẩu" in lower_msg or "credentials" in lower_msg:
                code = "AUTH_INVALID_CREDENTIALS"
            else:
                code = "AUTH_UNAUTHORIZED"
        elif status_code == 403:
            code = "AUTH_FORBIDDEN"
        elif status_code == 404:
            if "cơ sở" in lower_msg or "facility" in lower_msg:
                code = "FACILITY_NOT_FOUND"
            elif "sân" in lower_msg or "court" in lower_msg:
                code = "COURT_NOT_FOUND"
            else:
                code = "RESOURCE_NOT_FOUND"
        elif status_code == 409:
            if "email" in lower_msg:
                code = "AUTH_EMAIL_EXISTS"
            elif "phone" in lower_msg or "thoại" in lower_msg:
                code = "AUTH_PHONE_EXISTS"
            else:
                code = "CONFLICT"
        elif status_code == 400:
            code = "INVALID_REQUEST"
        elif status_code == 500:
            code = "INTERNAL_SERVER_ERROR"
        else:
            code = "ERROR"

    return error_response(status_code, code, message, details, headers=getattr(exc, "headers", None))


@app.exception_handler(RequestValidationError)
async def validation_exception_handler(request, exc: RequestValidationError):
    details = []
    for err in exc.errors():
        loc = err.get("loc", [])
        field = ".".join(str(l) for l in loc if l not in ("body", "query", "path"))
        details.append({
            "field": field or "body",
            "issue": err.get("msg", "Dữ liệu không hợp lệ"),
        })
    return JSONResponse(
        status_code=422,
        content={
            "success": False,
            "error": {
                "code": "VALIDATION_ERROR",
                "message": "Dữ liệu gửi lên không hợp lệ.",
                "details": details,
            },
            "detail": [{k: v for k, v in err.items() if k != "ctx"} for err in exc.errors()],
        },
    )


# Root endpoint
def root():
    return {
        "message": f"Welcome to {settings.PROJECT_NAME}",
        "docs": "/docs",
        "health": f"{settings.API_V1_STR}/health",
        "version": "1.0.0",
    }


# Include versioned API router
app.include_router(api_router, prefix=settings.API_V1_STR)

# Phải đặt cuối cùng: route bắt tất cả của frontend không được che route API
if settings.FRONTEND_DIST:
    mount_frontend(app, Path(settings.FRONTEND_DIST))
else:
    app.get("/", tags=["Root"])(root)
