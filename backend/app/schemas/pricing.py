from datetime import date
from typing import List
from pydantic import BaseModel, Field, model_validator

from app.core.pricing import PricingRuleIn


class PricingRulesReplace(BaseModel):
    rules: List[PricingRuleIn] = Field(..., description="Bộ quy tắc mới, thay thế toàn bộ bộ cũ của cơ sở")


class HolidayCreate(BaseModel):
    name: str = Field(..., min_length=1, max_length=255, description="Tên ngày lễ")
    holiday_date: date = Field(..., description="Ngày lễ (YYYY-MM-DD), không được trùng ngày đã có")
    recurring_yearly: bool = Field(default=False, description="Lặp lại hằng năm")


class HolidayUpdate(BaseModel):
    name: str | None = Field(default = None, min_length=1, max_length=255, description="Tên ngày lễ")
    holiday_date: date | None = Field(default = None,
        description="Ngày lễ (YYYY-MM-DD), không được trùng ngày đã có",
    )
    recurring_yearly: bool | None = Field(default=None, description="Lặp lại hằng năm")

    @model_validator(mode="after")
    def validate_patch_fields(self):
        if not self.model_fields_set:
            raise ValueError("Phải cung cấp ít nhất một trường cần cập nhật.")
        if any(getattr(self, field_name) is None for field_name in self.model_fields_set):
            raise ValueError("Các trường được cập nhật không được là null.")
        return self