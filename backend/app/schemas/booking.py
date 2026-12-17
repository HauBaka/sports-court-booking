from datetime import date
from decimal import Decimal
from typing import Annotated, List, Optional
from pydantic import AfterValidator, BaseModel, Field, StringConstraints


class BookingServiceItem(BaseModel):
    service_id: int
    quantity: int = Field(..., gt=0, description="Số lượng dịch vụ (phải lớn hơn 0)")


def _no_duplicate_slot_ids(value: List[int]) -> List[int]:
    if len(set(value)) != len(value):
        raise ValueError("time_slot_ids không được trùng nhau")
    return value


def _no_duplicate_services(value: Optional[List[BookingServiceItem]]) -> Optional[List[BookingServiceItem]]:
    if value:
        ids = [s.service_id for s in value]
        if len(set(ids)) != len(ids):
            raise ValueError("services không được trùng service_id, hãy gộp vào quantity")
    return value


SlotIdList = Annotated[List[int], AfterValidator(_no_duplicate_slot_ids)]
ServiceList = Annotated[Optional[List[BookingServiceItem]], AfterValidator(_no_duplicate_services)]


class BookingCalculatePriceIn(BaseModel):
    court_id: int = Field(..., description="ID sân con cần tính giá")
    play_date: date = Field(..., description="Ngày chơi (YYYY-MM-DD)")
    time_slot_ids: SlotIdList = Field(..., min_length=1, description="Danh sách ID các khung giờ chọn đặt (tối thiểu 1 khung)")
    services: ServiceList = Field(default=[], description="Danh sách dịch vụ đi kèm")


class SlotBreakdownItemSchema(BaseModel):
    time_slot_id: int
    start_time: str
    end_time: str
    base_price: int
    applied_rule: str
    multiplier: Decimal
    final_price: int


class PricingSummarySchema(BaseModel):
    subtotal: int
    service_total: int
    grand_total_amount: int


class DepositPolicySchema(BaseModel):
    policy_rule: str
    deposit_percentage: int
    deposit_amount_required: int
    remaining_amount_due_at_court: int


class UserWalletStatusSchema(BaseModel):
    current_balance: int
    is_balance_sufficient: bool
    balance_after_deposit: int


class BookingCalculatePriceResponseData(BaseModel):
    court_id: int
    court_name: str
    facility_name: str
    play_date: str
    time_range: str
    slots_breakdown: List[SlotBreakdownItemSchema]
    pricing_summary: PricingSummarySchema
    deposit_policy: DepositPolicySchema
    user_wallet_status: UserWalletStatusSchema


class BookingCreateIn(BaseModel):
    court_id: int = Field(..., description="ID sân con cần đặt")
    play_date: date = Field(..., description="Ngày chơi (YYYY-MM-DD)")
    time_slot_ids: SlotIdList = Field(..., min_length=1, description="Danh sách ID các khung giờ chọn đặt (tối thiểu 1 khung)")
    services: ServiceList = Field(default=[], description="Danh sách dịch vụ đi kèm")


class BookingCreateResponseData(BaseModel):
    booking_id: int
    court_id: int
    court_name: str
    play_date: str
    start_at: str
    status: str
    total_amount: int
    deposit_amount_required: int
    hold_expires_at: str


class BookingCancelIn(BaseModel):
    cancel_reason: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=500)]


class ExpireHoldsResponseData(BaseModel):
    total_expired_bookings_cancelled: int
    total_slots_released: int
    executed_at: str
