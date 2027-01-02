# Model khai báo bằng Column() kiểu cũ nên Pylance báo sai khi gán giá trị cho thuộc tính; runtime vẫn đúng.
# pyright: reportAttributeAccessIssue=false
import math
from datetime import time
from typing import Any, List, Optional, cast
from fastapi import APIRouter, Depends, File, Query, Response, UploadFile, status
from sqlalchemy import and_, func, or_
from sqlalchemy.orm import Session

from app.api.deps import (
    can_view_inactive_courts,
    get_current_user,
    get_db,
    get_facility_for_owner,
    get_optional_current_user,
    require_role,
)
from app.core.exceptions import BusinessException
from app.models.facility import Court, CourtSlot, Facility, Sport, TimeSlot
from app.models.user import User
from app.schemas.court import CourtCreate
from app.schemas.facility import FacilityCreate, FacilityUpdate
from app.services.image_storage import R2Storage, get_image_storage, read_image, single_file
from app.services.photo_service import FACILITY_PHOTOS, add_photo, delete_photo, get_cover_photo_urls, list_photos
from app.services.review_service import EMPTY_STATS, get_review_stats

router = APIRouter()


def to_float(value: Any) -> Optional[float]:
    return float(value) if value is not None else None


def format_time(t) -> str:
    if isinstance(t, str):
        return t
    return t.strftime("%H:%M:%S")


def format_court(court: Court) -> dict:
    return {
        "id": court.id,
        "facility_id": court.facility_id,
        "name": court.name,
        "sport_id": court.sport_id,
        "court_type": court.court_type,
        "environment": court.environment,
        "open_time": format_time(court.open_time),
        "close_time": format_time(court.close_time),
        "is_active": court.is_active,
    }


EARTH_RADIUS_KM = 6371.0088
KM_PER_DEGREE = 111.0


def haversine_km(lat1: float, lng1: float, lat2: float, lng2: float) -> float:
    """Khoảng cách đường tròn lớn giữa hai toạ độ, đơn vị km."""
    phi1, phi2 = math.radians(lat1), math.radians(lat2)
    d_phi = phi2 - phi1
    d_lambda = math.radians(lng2 - lng1)
    a = math.sin(d_phi / 2) ** 2 + math.cos(phi1) * math.cos(phi2) * math.sin(d_lambda / 2) ** 2
    return 2 * EARTH_RADIUS_KM * math.asin(min(1.0, math.sqrt(a)))


def bounding_box(lat: float, lng: float, radius_km: float) -> tuple:
    """Khung chữ nhật bao hình tròn: (lat_min, lat_max, lng_min, lng_max).

    1° vĩ độ ≈ 111 km. 1° kinh độ chỉ dài 111 * cos(vĩ độ) km nên độ lệch kinh độ phải chia thêm cho cos(lat),
    nếu không khung quá hẹp và cắt nhầm cơ sở nằm sát mép đông/tây của bán kính.
    Gần cực (cos ~ 0) thì bỏ giới hạn kinh độ (trả None) để không loại nhầm.
    """
    d_lat = radius_km / KM_PER_DEGREE
    cos_lat = math.cos(math.radians(lat))
    if cos_lat < 1e-6 or radius_km / (KM_PER_DEGREE * cos_lat) >= 180:
        return lat - d_lat, lat + d_lat, None, None
    d_lng = radius_km / (KM_PER_DEGREE * cos_lat)
    return lat - d_lat, lat + d_lat, lng - d_lng, lng + d_lng


def format_facility(
    facility: Facility,
    min_price: Optional[int] = 0,
    max_price: Optional[int] = 0,
    total_courts: int = 0,
    avg_rating: Optional[float] = None,
    review_count: int = 0,
    distance_km: Optional[float] = None,
    cover_photo: Optional[str] = None,
) -> dict:
    return {
        "id": facility.id,
        "name": facility.name,
        "owner_id": facility.owner_id,
        "address": facility.address,
        "city": facility.city,
        "district": facility.district,
        "latitude": to_float(facility.latitude),
        "longitude": to_float(facility.longitude),
        "open_time": format_time(facility.open_time),
        "close_time": format_time(facility.close_time),
        "is_active": facility.is_active,
        "min_price": min_price,
        "max_price": max_price,
        "total_courts": total_courts,
        "avg_rating": avg_rating,
        "review_count": review_count,
        "distance_km": distance_km,
        "cover_photo": cover_photo,
    }


# ==============================================================================
# 2.1 Tra cứu danh sách cơ sở thể thao (Public)
# ==============================================================================
@router.get("/facilities", summary="Tra cứu danh sách cơ sở thể thao")
def list_facilities(
    sport_id: Optional[int] = Query(None, description="Lọc theo ID môn thể thao"),
    city: Optional[str] = Query(None, description="Lọc theo tỉnh/thành phố"),
    search: Optional[str] = Query(None, description="Tìm kiếm theo tên cơ sở hoặc địa chỉ"),
    lat: Optional[float] = Query(None, ge=-90, le=90, description="Vĩ độ vị trí của khách (cần đủ cả lat, lng, radius_km)"),
    lng: Optional[float] = Query(None, ge=-180, le=180, description="Kinh độ vị trí của khách (cần đủ cả lat, lng, radius_km)"),
    # le=20040 (hơn nửa chu vi Trái Đất): chặn inf, nếu không between(-inf, inf) làm MySQL báo lỗi 500, và chặn bán kính vô nghĩa kéo cả bảng vào bộ nhớ
    radius_km: Optional[float] = Query(None, gt=0, le=20040, description="Bán kính tìm kiếm tính bằng km, tối đa 20040 (cần đủ cả lat, lng, radius_km)"),
    page: int = Query(1, ge=1, description="Trang hiện tại (1-indexed)"),
    limit: int = Query(10, ge=1, le=100, description="Số lượng trên một trang"),
    db: Session = Depends(get_db),
):
    # lat, lng, radius_km đi cùng nhau: đủ cả ba hoặc không có cái nào
    geo_params = {"lat": lat, "lng": lng, "radius_km": radius_km}
    missing = [name for name, value in geo_params.items() if value is None]
    if missing and len(missing) < len(geo_params):
        raise BusinessException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            code="VALIDATION_ERROR",
            message="Dữ liệu gửi lên không hợp lệ.",
            details=[
                {"field": name, "issue": "lat, lng và radius_km phải được gửi cùng nhau."}
                for name in missing
            ],
        )

    query = db.query(Facility).filter(Facility.is_active == True)

    if sport_id is not None:
        query = query.filter(
            Facility.courts.any(
                and_(Court.sport_id == sport_id, Court.is_active == True)
            )
        )

    if city and city.strip():
        query = query.filter(Facility.city.ilike(f"%{city.strip()}%"))

    if search and search.strip():
        term = f"%{search.strip()}%"
        query = query.filter(
            or_(
                Facility.name.ilike(term),
                Facility.address.ilike(term),
            )
        )

    distance_map: dict = {}
    if lat is not None and lng is not None and radius_km is not None:
        # Lọc thô bằng khung chữ nhật ngay trong SQL. Cơ sở thiếu tọa độ (NULL) tự bị loại vì so sánh với NULL không đúng.
        lat_min, lat_max, lng_min, lng_max = bounding_box(lat, lng, radius_km)
        query = query.filter(Facility.latitude.between(lat_min, lat_max))
        if lng_min is not None:
            query = query.filter(Facility.longitude.between(lng_min, lng_max))

        # Khoảng cách tính ở Python nên không phân trang bằng SQL được: tính hết các cơ sở trong khung,
        # loại cơ sở ngoài bán kính, sắp tăng dần theo khoảng cách rồi mới cắt trang.
        nearby = []
        for f in query.all():
            distance = haversine_km(lat, lng, cast(float, to_float(f.latitude)), cast(float, to_float(f.longitude)))
            if distance <= radius_km:
                nearby.append((distance, f))
        nearby.sort(key=lambda item: (item[0], item[1].id))

        total = len(nearby)
        offset = (page - 1) * limit
        page_items = nearby[offset:offset + limit]
        facilities = [f for _, f in page_items]
        distance_map = {f.id: round(d, 2) for d, f in page_items}
    else:
        total = query.count()
        offset = (page - 1) * limit
        facilities = query.order_by(Facility.id.asc()).offset(offset).limit(limit).all()
    total_pages = math.ceil(total / limit) if total > 0 else 0

    # Gộp tính giá và số sân của cả trang bằng 2 query GROUP BY thay vì 2 query cho mỗi cơ sở
    facility_ids = [f.id for f in facilities]
    price_map = {}
    count_map = {}
    review_map = get_review_stats(db, facility_ids)
    cover_map = get_cover_photo_urls(db, FACILITY_PHOTOS, facility_ids)
    if facility_ids:
        price_rows = (
            db.query(
                Court.facility_id,
                func.min(CourtSlot.base_price),
                func.max(CourtSlot.base_price),
            )
            .join(CourtSlot, CourtSlot.court_id == Court.id)
            .filter(
                Court.facility_id.in_(facility_ids),
                Court.is_active == True,
                CourtSlot.is_active == True,
            )
            .group_by(Court.facility_id)
            .all()
        )
        price_map = {row[0]: (row[1], row[2]) for row in price_rows}

        count_rows = (
            db.query(Court.facility_id, func.count(Court.id))
            .filter(Court.facility_id.in_(facility_ids), Court.is_active == True)
            .group_by(Court.facility_id)
            .all()
        )
        count_map = {row[0]: row[1] for row in count_rows}

    data = []
    for f in facilities:
        min_p, max_p = price_map.get(f.id, (0, 0))
        avg_rating, review_count = review_map.get(f.id, EMPTY_STATS)
        data.append(
            format_facility(
                f,
                min_price=int(min_p or 0),
                max_price=int(max_p or 0),
                total_courts=count_map.get(f.id, 0),
                avg_rating=avg_rating,
                review_count=review_count,
                distance_km=distance_map.get(f.id),
                cover_photo=cover_map.get(f.id),
            )
        )

    return {
        "success": True,
        "message": "Lấy danh sách cơ sở thể thao thành công.",
        "data": data,
        "meta": {
            "page": page,
            "limit": limit,
            "total": total,
            "total_pages": total_pages,
        },
    }


# ==============================================================================
# 2.2 Xem chi tiết cơ sở thể thao và danh sách sân con (Public)
# ==============================================================================
@router.get(
    "/facilities/{id}",
    summary="Xem chi tiết cơ sở thể thao và danh sách sân con",
    openapi_extra={"security": [{}]},
)
def get_facility_detail(
    id: int,
    response: Response,
    db: Session = Depends(get_db),
    current_user: Optional[User] = Depends(get_optional_current_user),
):
    facility = db.query(Facility).filter(Facility.id == id, Facility.is_active == True).first()
    if not facility:
        raise BusinessException(
            status_code=status.HTTP_404_NOT_FOUND,
            code="FACILITY_NOT_FOUND",
            message=f"Cơ sở thể thao với ID {id} không tồn tại hoặc đã ngưng hoạt động.",
        )

    response.headers["Vary"] = "Authorization"
    courts = _visible_facility_courts(db, facility, current_user)
    avg_rating, review_count = get_review_stats(db, [facility.id]).get(facility.id, EMPTY_STATS)

    data = {
        "id": facility.id,
        "name": facility.name,
        "owner_id": facility.owner_id,
        "address": facility.address,
        "city": facility.city,
        "district": facility.district,
        "latitude": to_float(facility.latitude),
        "longitude": to_float(facility.longitude),
        "open_time": format_time(facility.open_time),
        "close_time": format_time(facility.close_time),
        "description": facility.description,
        "is_active": facility.is_active,
        "avg_rating": avg_rating,
        "review_count": review_count,
        "photos": list_photos(db, FACILITY_PHOTOS, cast(int, facility.id)),
        "courts": [format_court(c) for c in courts],
    }

    return {
        "success": True,
        "message": "Lấy chi tiết cơ sở thành công.",
        "data": data,
    }


def _format_facility_basic(facility: Facility) -> dict:
    return {
        "id": facility.id,
        "name": facility.name,
        "owner_id": facility.owner_id,
        "address": facility.address,
        "city": facility.city,
        "district": facility.district,
        "latitude": to_float(facility.latitude),
        "longitude": to_float(facility.longitude),
        "open_time": format_time(facility.open_time),
        "close_time": format_time(facility.close_time),
        "description": facility.description,
        "is_active": facility.is_active,
    }


# ==============================================================================
# 2.3 Tạo cơ sở thể thao mới (Chủ sân - Owner)
# ==============================================================================
@router.post("/facilities", status_code=status.HTTP_201_CREATED, summary="Tạo cơ sở thể thao mới")
def create_facility(
    body: FacilityCreate,
    current_user: User = Depends(require_role("owner")),
    db: Session = Depends(get_db),
):
    facility = Facility(
        owner_id=current_user.id,
        name=body.name,
        address=body.address,
        city=body.city,
        district=body.district,
        latitude=body.latitude,
        longitude=body.longitude,
        open_time=body.open_time,
        close_time=body.close_time,
        description=body.description,
        is_active=True,
    )

    db.add(facility)
    db.commit()
    db.refresh(facility)

    return {
        "success": True,
        "message": "Tạo cơ sở thể thao thành công.",
        "data": _format_facility_basic(facility),
    }


_FACILITY_UPDATABLE_FIELDS = (
    "name",
    "address",
    "city",
    "district",
    "latitude",
    "longitude",
    "open_time",
    "close_time",
    "description",
)


@router.patch("/facilities/{id}", summary="Cập nhật thông tin cơ sở thể thao")
def update_facility(
    id: int,
    body: FacilityUpdate,
    current_user: User = Depends(require_role("owner")),
    facility: Facility = Depends(get_facility_for_owner),
    db: Session = Depends(get_db),
):
    cur_open = cast(time, facility.open_time)
    cur_close = cast(time, facility.close_time)
    new_open = body.open_time if body.open_time is not None else cur_open
    new_close = body.close_time if body.close_time is not None else cur_close

    if (body.open_time is not None or body.close_time is not None) and new_open >= new_close:
        raise BusinessException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            code="VALIDATION_ERROR",
            message="Giờ mở cửa (open_time) phải trước giờ đóng cửa (close_time).",
            details=[{"field": "open_time", "issue": "open_time phải nhỏ hơn close_time."}],
        )

    try:
        for field in _FACILITY_UPDATABLE_FIELDS:
            if field in body.model_fields_set:
                setattr(facility, field, getattr(body, field))
        db.commit()
        db.refresh(facility)
    except Exception:
        db.rollback()
        raise

    return {
        "success": True,
        "message": "Cập nhật thông tin cơ sở thể thao thành công.",
        "data": _format_facility_basic(facility),
    }


# ==============================================================================
# 2.4 Lấy danh sách sân con của một cơ sở (Public)
# ==============================================================================
@router.get(
    "/facilities/{id}/courts",
    summary="Lấy danh sách sân con của một cơ sở",
    openapi_extra={"security": [{}]},
)
def list_facility_courts(
    id: int,
    response: Response,
    db: Session = Depends(get_db),
    current_user: Optional[User] = Depends(get_optional_current_user),
):
    facility = db.query(Facility).filter(Facility.id == id, Facility.is_active == True).first()
    if not facility:
        raise BusinessException(
            status_code=status.HTTP_404_NOT_FOUND,
            code="FACILITY_NOT_FOUND",
            message=f"Cơ sở thể thao với ID {id} không tồn tại hoặc đã ngưng hoạt động.",
        )

    response.headers["Vary"] = "Authorization"
    courts = _visible_facility_courts(db, facility, current_user)

    return {
        "success": True,
        "message": "Lấy danh sách sân con thành công.",
        "data": [format_court(c) for c in courts],
    }


def _visible_facility_courts(
    db: Session, facility: Facility, current_user: Optional[User]
) -> list[Court]:
    courts = db.query(Court).filter(Court.facility_id == facility.id)
    if not can_view_inactive_courts(facility, current_user):
        courts = courts.filter(Court.is_active == True)
    return courts.order_by(Court.id.asc()).all()


# ==============================================================================
# 2.5 Tạo sân con mới thuộc cơ sở thể thao (Chủ sân - Owner)
# ==============================================================================
@router.post(
    "/facilities/{id}/courts",
    status_code=status.HTTP_201_CREATED,
    summary="Tạo sân con mới thuộc cơ sở thể thao",
)
def create_court_for_facility(
    id: int,
    body: CourtCreate,
    current_user: User = Depends(require_role("owner")),
    facility: Facility = Depends(get_facility_for_owner),
    db: Session = Depends(get_db),
):
    # Kiểm tra giờ hoạt động của sân con phải nằm trong giờ mở cửa của cơ sở
    facility_open = cast(time, facility.open_time)
    facility_close = cast(time, facility.close_time)
    if body.open_time < facility_open or body.close_time > facility_close:
        raise BusinessException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            code="VALIDATION_ERROR",
            message="Giờ hoạt động của sân con phải nằm trong giờ mở cửa của cơ sở thể thao.",
            details=[
                {
                    "field": "open_time",
                    "issue": f"Giờ mở cửa và đóng cửa phải nằm trong khoảng {facility_open} - {facility_close}.",
                }
            ],
        )

    if not db.query(Sport.id).filter(Sport.id == body.sport_id).first():
        raise BusinessException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            code="VALIDATION_ERROR",
            message="Môn thể thao không tồn tại.",
            details=[{"field": "sport_id", "issue": f"sport_id {body.sport_id} không tồn tại."}],
        )

    try:
        court = Court(
            facility_id=facility.id,
            sport_id=body.sport_id,
            name=body.name,
            court_type=body.court_type,
            environment=body.environment,
            open_time=body.open_time,
            close_time=body.close_time,
            is_active=True,
        )
        db.add(court)
        db.flush()  # Sinh court.id nhưng chưa commit

        # Lấy tất cả khung giờ trong hệ thống nằm trong [open_time, close_time]
        matching_slots = (
            db.query(TimeSlot)
            .filter(
                TimeSlot.start_time >= court.open_time,
                TimeSlot.end_time <= court.close_time,
            )
            .order_by(TimeSlot.start_time.asc())
            .all()
        )

        # Không có khung giờ nào nằm trọn trong [open_time, close_time] thì sân không thể đặt được
        if not matching_slots:
            raise BusinessException(
                status_code=status.HTTP_400_BAD_REQUEST,
                code="TIME_SLOT_INVALID",
                message="Giờ hoạt động không chứa khung giờ nào hợp lệ. Vui lòng chọn giờ khớp với các khung giờ của hệ thống.",
            )

        # Trigger trg_courts_after_insert (MySQL) có thể đã tự tạo court_slots với giá 0:
        # slot nào đã có thì cập nhật giá, slot nào chưa có thì tạo mới (tránh trùng uq_court_slots).
        existing_slots = {
            cs.time_slot_id: cs
            for cs in db.query(CourtSlot).filter(CourtSlot.court_id == court.id).all()
        }
        for slot in matching_slots:
            existing = existing_slots.get(slot.id)
            if existing is not None:
                existing.base_price = body.default_base_price
                existing.is_active = True
            else:
                db.add(
                    CourtSlot(
                        court_id=court.id,
                        time_slot_id=slot.id,
                        base_price=body.default_base_price,
                        is_active=True,
                    )
                )

        db.commit()
        db.refresh(court)

        return {
            "success": True,
            "message": "Tạo sân con thành công.",
            "data": format_court(court),
        }
    except Exception:
        db.rollback()
        raise


# ==============================================================================
# 7.2 Thêm ảnh cơ sở (Chủ sân sở hữu cơ sở)
# ==============================================================================
@router.post(
    "/facilities/{facility_id}/photos",
    status_code=status.HTTP_201_CREATED,
    summary="Thêm ảnh cơ sở",
)
def add_facility_photo(
    facility_id: int,
    file: List[UploadFile] = File(..., description="Đúng một tệp ảnh JPEG, PNG hoặc WebP, tối đa 5 MB"),
    current_user: User = Depends(require_role("owner")),
    facility: Facility = Depends(get_facility_for_owner),
    storage: R2Storage = Depends(get_image_storage),
    db: Session = Depends(get_db),
):
    data, content_type = read_image(single_file(file))
    photo = add_photo(db, storage, FACILITY_PHOTOS, cast(int, facility.id), data, content_type)

    return {
        "success": True,
        "message": "Thêm ảnh cơ sở thành công.",
        "data": {
            "id": photo.id,
            "facility_id": photo.facility_id,
            "url": photo.url,
            "is_primary": bool(photo.is_primary),
            "sort_order": photo.sort_order,
        },
    }


# ==============================================================================
# 7.3 Xóa ảnh cơ sở (Chủ sân sở hữu cơ sở)
# ==============================================================================
@router.delete("/facilities/{facility_id}/photos/{photo_id}", summary="Xóa ảnh cơ sở")
def delete_facility_photo(
    facility_id: int,
    photo_id: int,
    current_user: User = Depends(require_role("owner")),
    facility: Facility = Depends(get_facility_for_owner),
    storage: R2Storage = Depends(get_image_storage),
    db: Session = Depends(get_db),
):
    delete_photo(db, storage, FACILITY_PHOTOS, cast(int, facility.id), photo_id)
    return {
        "success": True,
        "message": "Xóa ảnh cơ sở thành công.",
        "data": None,
    }
