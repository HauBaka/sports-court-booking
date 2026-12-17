from typing import Any, Optional

from pydantic import BaseModel, Field, StrictStr, field_validator

REVIEW_COMMENT_MAX_LENGTH = 1000


class ReviewCreateIn(BaseModel):
    # Giữ giá trị gốc (Any) để endpoint kiểm tra kiểu nghiêm ngặt và trả RATING_INVALID thay vì VALIDATION_ERROR.
    # Thiếu hẳn trường vẫn là VALIDATION_ERROR vì trường bắt buộc.
    rating: Any = Field(..., description="Số nguyên JSON từ 1 đến 5")
    comment: Optional[StrictStr] = Field(None, description="Tối đa 1.000 ký tự sau khi bỏ khoảng trắng hai đầu")

    @field_validator("comment")
    @classmethod
    def normalize_comment(cls, value: Optional[str]) -> Optional[str]:
        if value is None:
            return None
        value = value.strip()
        if not value:
            return None
        if len(value) > REVIEW_COMMENT_MAX_LENGTH:
            raise ValueError(f"Bình luận tối đa {REVIEW_COMMENT_MAX_LENGTH} ký tự.")
        return value


def is_valid_rating(value: Any) -> bool:
    """Chỉ chấp nhận int thật (loại bool, float như 5.0, chuỗi "5", null)."""
    return type(value) is int and 1 <= value <= 5
