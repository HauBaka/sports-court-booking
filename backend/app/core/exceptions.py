from typing import Any, Mapping, Optional
from fastapi import HTTPException
from fastapi.responses import JSONResponse


class BusinessException(HTTPException):
    """
    Ngoại lệ nghiệp vụ có cấu trúc mã lỗi chuẩn theo docs/api-conventions.md.
    """

    def __init__(
        self,
        status_code: int,
        code: str,
        message: str,
        details: Optional[Any] = None,
        headers: Optional[dict] = None,
    ):
        super().__init__(
            status_code=status_code,
            detail={"code": code, "message": message, "details": details},
            headers=headers,
        )
        self.code = code
        self.message = message
        self.details = details


def error_response(
    status_code: int,
    code: str,
    message: str,
    details: Optional[Any] = None,
    headers: Optional[Mapping[str, str]] = None,
) -> JSONResponse:
    """Response lỗi theo format chung, dùng cho exception handler và middleware."""
    return JSONResponse(
        status_code=status_code,
        content={
            "success": False,
            "error": {"code": code, "message": message, "details": details},
            "detail": message,
        },
        headers=headers,
    )
