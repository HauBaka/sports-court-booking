from fastapi import APIRouter, Depends, status
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.api.deps import get_current_user, get_db, require_role
from app.core.exceptions import BusinessException
from app.models.pricing import Holiday, PricingRule
from app.models.user import User
from app.schemas.pricing import HolidayCreate, HolidayUpdate

router = APIRouter()


def format_holiday(holiday: Holiday) -> dict:
    return {
        "id": holiday.id,
        "name": holiday.name,
        "holiday_date": holiday.holiday_date.isoformat(),
        "recurring_yearly": bool(holiday.recurring_yearly),
    }


# ==============================================================================
# 2.9 Danh sách ngày lễ (mọi người dùng đã đăng nhập)
# ==============================================================================
@router.get("/holidays", summary="Lấy danh sách ngày lễ")
def list_holidays(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    holidays = db.query(Holiday).order_by(Holiday.holiday_date.asc()).all()
    return {
        "success": True,
        "message": "Lấy danh mục ngày lễ thành công.",
        "data": [format_holiday(h) for h in holidays],
    }


# ==============================================================================
# 2.10 Thêm ngày lễ (chỉ Admin)
# ==============================================================================
@router.post("/admin/holidays", status_code=status.HTTP_201_CREATED, summary="Thêm ngày lễ mới")
def create_holiday(
    body: HolidayCreate,
    current_user: User = Depends(require_role("admin")),
    db: Session = Depends(get_db),
):
    conflict = BusinessException(
        status_code=status.HTTP_409_CONFLICT,
        code="HOLIDAY_DATE_EXISTS",
        message=f"Ngày {body.holiday_date.isoformat()} đã có trong danh sách ngày lễ.",
    )

    if db.query(Holiday.id).filter(Holiday.holiday_date == body.holiday_date).first():
        raise conflict

    holiday = Holiday(
        name=body.name,
        holiday_date=body.holiday_date,
        recurring_yearly=body.recurring_yearly,
    )
    db.add(holiday)
    try:
        db.commit()
    except IntegrityError:
        # Hai request cùng ngày chạy song song: UNIQUE của DB là chốt chặn cuối cùng
        db.rollback()
        raise conflict
    db.refresh(holiday)

    return {
        "success": True,
        "message": "Thêm ngày lễ mới thành công.",
        "data": format_holiday(holiday),
    }

# ==============================================================================
# 2.17 Sửa ngày lễ (chỉ Admin)
# ==============================================================================
@router.patch("/admin/holidays/{holiday_id}", summary="Cập nhật thông tin ngày lễ")
def update_holiday(
    holiday_id: int,
    body: HolidayUpdate,
    current_user: User = Depends(require_role("admin")),
    db: Session = Depends(get_db),
):
    holiday = db.query(Holiday).filter(Holiday.id == holiday_id).first()
    if not holiday:
        raise BusinessException(
            status_code=status.HTTP_404_NOT_FOUND,
            code="HOLIDAY_NOT_FOUND",
            message=f"Không tìm thấy ngày lễ với ID {holiday_id}.",
        )

    updates = body.model_dump(exclude_unset=True)

    if "holiday_date" in updates:
        conflict = BusinessException(
            status_code=status.HTTP_409_CONFLICT,
            code="HOLIDAY_DATE_EXISTS",
            message=f"Ngày {updates['holiday_date'].isoformat()} đã có trong danh sách ngày lễ.",
        )
        duplicate = (
            db.query(Holiday.id)
            .filter(
                Holiday.holiday_date == updates["holiday_date"],
                Holiday.id != holiday_id,
            )
            .first()
        )
        if duplicate:
            raise conflict

    for field_name, value in updates.items():
        setattr(holiday, field_name, value)

    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        if "holiday_date" in updates:
            raise conflict
        raise

    db.refresh(holiday)
    return {
        "success": True,
        "message": "Cập nhật ngày lễ thành công.",
        "data": format_holiday(holiday),
    }

# ==============================================================================
# 2.18 Xóa ngày lễ (chỉ Admin)
# ==============================================================================
@router.delete("/admin/holidays/{holiday_id}", summary = "Xoá ngày lễ")
def delete_holiday(
    holiday_id: int,
    current_user: User = Depends(require_role("admin")),
    db: Session = Depends(get_db)
):
    holiday = db.query(Holiday).filter(Holiday.id == holiday_id).first()
    if not holiday:
        raise BusinessException(
            status_code=status.HTTP_404_NOT_FOUND,
            code="HOLIDAY_NOT_FOUND",
            message=f"Không tìm thấy ngày lễ với ID {holiday_id}"
        )

    is_in_use = (
        db.query(PricingRule.id)
        .filter(PricingRule.holiday_id == holiday_id)
        .first()
    )

    if is_in_use:
        raise BusinessException(
            status_code=status.HTTP_409_CONFLICT,
            code="HOLIDAY_IN_USE",
            message="Không thể xóa ngày lễ đang được sử dụng trong quy tắc giá"
        )

    try:
        db.delete(holiday)
        db.commit()
    except IntegrityError:
        db.rollback()
        raise BusinessException(
            status_code=status.HTTP_409_CONFLICT,
            code="HOLIDAY_IN_USE",
            message="Không thể xóa ngày lễ đang được sử dụng trong quy tắc giá"
        )

    return {
        "success" : True,
        "message" : "Xóa ngày lễ thành công.",
        "data" : None,
    }
    
    