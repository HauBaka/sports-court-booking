"""
Giới hạn kích thước request body ở tầng ASGI, trước khi FastAPI parse body và chạy dependency.

FastAPI ghi hết phần file của multipart ra đĩa tạm rồi mới gọi get_current_user và read_image,
nên giới hạn 5 MB trong read_image không ngăn được request lớn làm đầy đĩa server.
"""
from starlette.types import ASGIApp, Message, Receive, Scope, Send

from app.core.exceptions import BusinessException, error_response

MAX_BODY_BYTES = 6 * 1024 * 1024  # ảnh tối đa 5 MB cộng phần multipart


def _body_too_large() -> BusinessException:
    return BusinessException(
        status_code=413,
        code="FILE_TOO_LARGE",
        message="Dữ liệu gửi lên vượt quá giới hạn 6 MB.",
    )


def _declared_length(scope: Scope) -> int:
    """Content-Length client khai; 0 nếu thiếu hoặc không phải số (khi đó chỉ dựa vào số byte thực nhận)."""
    for name, value in scope["headers"]:
        if name == b"content-length":
            return int(value) if value.isdigit() else 0
    return 0


class BodySizeLimitMiddleware:
    """Trả 413 cho request dưới `path_prefix` có body vượt MAX_BODY_BYTES."""

    def __init__(self, app: ASGIApp, path_prefix: str):
        self.app = app
        self.path_prefix = path_prefix.rstrip("/") + "/"

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http" or not scope["path"].startswith(self.path_prefix):
            await self.app(scope, receive, send)
            return

        if _declared_length(scope) > MAX_BODY_BYTES:
            exc = _body_too_large()
            await error_response(exc.status_code, exc.code, exc.message)(scope, receive, send)
            return

        received = 0

        async def limited_receive() -> Message:
            nonlocal received
            message = await receive()
            if message["type"] == "http.request":
                received += len(message.get("body", b""))
                if received > MAX_BODY_BYTES:
                    # FastAPI ném lại nguyên HTTPException gặp khi đọc body và Starlette đóng file tạm,
                    # nên lỗi đi qua http_exception_handler như mọi lỗi nghiệp vụ khác.
                    raise _body_too_large()
            return message

        await self.app(scope, limited_receive, send)
