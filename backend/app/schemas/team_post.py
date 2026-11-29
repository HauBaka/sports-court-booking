from typing import Annotated, Literal, Optional

from pydantic import BaseModel, Field, StringConstraints

TeamPostStatus = Literal["OPEN", "CLOSED", "CANCELLED"]


class TeamPostCreateIn(BaseModel):
    booking_id: int = Field(..., description="ID đơn đặt sân đã cọc của người đăng")
    title: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=500)]
    # Chặn trên theo kiểu INT của cột, số lớn hơn sẽ làm CSDL báo lỗi
    players_needed: int = Field(..., ge=1, le=2_147_483_647, description="Số người cần tìm")


class TeamPostApplicationCreateIn(BaseModel):
    # Cột TEXT chứa tối đa 65.535 byte, utf8mb4 tốn tối đa 4 byte mỗi ký tự
    message: Optional[str] = Field(default=None, max_length=16_000)


class TeamPostApplicationReviewIn(BaseModel):
    status: Literal["ACCEPTED", "REJECTED"]
