"""
Thêm và xóa ảnh cơ sở, ảnh sân con theo quy tắc chung Epic 7 (docs/api-endpoints.md).

Thêm ảnh:
1. Kiểm nhanh giới hạn để không tải lên R2 khi chắc chắn đã đủ ảnh.
2. Tải object lên R2 (ngoài transaction, không giữ khóa khi gọi mạng).
3. Transaction mới: khóa dòng cơ sở/sân (SELECT ... FOR UPDATE), đếm lại, tính sort_order, ghi metadata.
   Bất kỳ bước nào lỗi thì rollback và dọn object vừa tải lên.

Xóa ảnh: xóa object trên R2 trước (lỗi thì 503, CSDL giữ nguyên để xóa lại), rồi trong một transaction
xóa bản ghi và chuyển ảnh chính sang ảnh đứng đầu còn lại. Object đã vắng mặt được xem là đã xóa.
"""
# pyright: reportGeneralTypeIssues=false, reportAttributeAccessIssue=false
from typing import Any, Dict, Iterable, Type

from fastapi import status
from sqlalchemy import func
from sqlalchemy.orm import Session

from app.core.exceptions import BusinessException
from app.models.facility import Court, CourtPhoto, Facility, FacilityPhoto
from app.services.image_storage import R2Storage

FACILITY_PHOTO_LIMIT = 10
COURT_PHOTO_LIMIT = 5


class _PhotoSet:
    """Mô tả một bộ ảnh: bảng ảnh, cột khóa ngoại, bảng cha để khóa dòng, giới hạn và thư mục trên R2."""

    def __init__(self, model: Type[Any], parent_column: str, parent_model: Type[Any], limit: int, folder: str):
        self.model = model
        self.parent_column = parent_column
        self.parent_model = parent_model
        self.limit = limit
        self.folder = folder

    def fk(self):
        return getattr(self.model, self.parent_column)


FACILITY_PHOTOS = _PhotoSet(FacilityPhoto, "facility_id", Facility, FACILITY_PHOTO_LIMIT, "facilities")
COURT_PHOTOS = _PhotoSet(CourtPhoto, "court_id", Court, COURT_PHOTO_LIMIT, "courts")


def _limit_reached(photo_set: _PhotoSet) -> BusinessException:
    target = "cơ sở" if photo_set is FACILITY_PHOTOS else "sân con"
    return BusinessException(
        status_code=status.HTTP_409_CONFLICT,
        code="PHOTO_LIMIT_REACHED",
        message=f"Mỗi {target} chỉ được tối đa {photo_set.limit} ảnh.",
    )


def _count(db: Session, photo_set: _PhotoSet, parent_id: int) -> int:
    return db.query(func.count(photo_set.model.id)).filter(photo_set.fk() == parent_id).scalar() or 0


def _lock_parent(db: Session, photo_set: _PhotoSet, parent_id: int) -> None:
    db.query(photo_set.parent_model.id).filter(photo_set.parent_model.id == parent_id).with_for_update().one()


def format_photo(photo: Any) -> dict:
    return {
        "id": photo.id,
        "url": photo.url,
        "is_primary": bool(photo.is_primary),
        "sort_order": photo.sort_order,
    }


def list_photos(db: Session, photo_set: _PhotoSet, parent_id: int) -> list:
    """Danh sách ảnh theo sort_order ASC, id ASC cho API chi tiết 2.2 và 2.6."""
    photos = (
        db.query(photo_set.model)
        .filter(photo_set.fk() == parent_id)
        .order_by(photo_set.model.sort_order.asc(), photo_set.model.id.asc())
        .all()
    )
    return [format_photo(p) for p in photos]


def get_cover_photo_urls(db: Session, photo_set: _PhotoSet, parent_ids: Iterable[int]) -> Dict[int, str]:
    """
    URL ảnh bìa của nhiều cơ sở/sân bằng một truy vấn (tránh N+1).
    Ảnh bìa là ảnh is_primary. Bộ ảnh cũ chưa có ảnh chính thì lấy ảnh đầu theo sort_order, id (quy tắc Epic 7).
    Nơi chưa có ảnh không có trong kết quả.
    """
    ids = list(set(parent_ids))
    if not ids:
        return {}
    rows = (
        db.query(photo_set.fk(), photo_set.model.url)
        .filter(photo_set.fk().in_(ids))
        .order_by(
            photo_set.model.is_primary.desc(),
            photo_set.model.sort_order.asc(),
            photo_set.model.id.asc(),
        )
        .all()
    )
    covers: Dict[int, str] = {}
    for parent_id, url in rows:
        covers.setdefault(parent_id, url)
    return covers


def add_photo(
    db: Session,
    storage: R2Storage,
    photo_set: _PhotoSet,
    parent_id: int,
    data: bytes,
    content_type: str,
) -> Any:
    if _count(db, photo_set, parent_id) >= photo_set.limit:
        raise _limit_reached(photo_set)

    url = storage.upload(data, content_type, photo_set.folder)

    try:
        # Kết thúc transaction đọc của dependency để lần đếm sau khóa thấy dữ liệu mới nhất
        db.rollback()
        _lock_parent(db, photo_set, parent_id)

        if _count(db, photo_set, parent_id) >= photo_set.limit:
            raise _limit_reached(photo_set)

        max_order = (
            db.query(func.max(photo_set.model.sort_order)).filter(photo_set.fk() == parent_id).scalar()
        )
        is_first = max_order is None
        photo = photo_set.model(
            url=url,
            is_primary=is_first,
            sort_order=0 if is_first else int(max_order) + 1,
        )
        setattr(photo, photo_set.parent_column, parent_id)
        db.add(photo)
        db.commit()
    except Exception:
        db.rollback()
        storage.try_delete_url(url)
        raise

    # Đã commit: bản ghi trỏ tới object nên mọi lỗi từ đây không được dọn object trên R2
    db.refresh(photo)
    return photo


def delete_photo(
    db: Session,
    storage: R2Storage,
    photo_set: _PhotoSet,
    parent_id: int,
    photo_id: int,
) -> None:
    photo = (
        db.query(photo_set.model)
        .filter(photo_set.model.id == photo_id, photo_set.fk() == parent_id)
        .first()
    )
    if photo is None:
        raise BusinessException(
            status_code=status.HTTP_404_NOT_FOUND,
            code="RESOURCE_NOT_FOUND",
            message=f"Không tìm thấy ảnh với ID {photo_id}.",
        )

    # Xóa object trước: lỗi thì trả 503 và giữ bản ghi để người dùng xóa lại
    storage.delete_url(photo.url)

    try:
        db.rollback()
        _lock_parent(db, photo_set, parent_id)

        photo = (
            db.query(photo_set.model)
            .filter(photo_set.model.id == photo_id, photo_set.fk() == parent_id)
            .first()
        )
        if photo is None:
            # Request khác vừa xóa xong, kết quả đã như mong muốn
            return

        was_primary = bool(photo.is_primary)
        db.delete(photo)
        db.flush()

        if was_primary:
            next_photo = (
                db.query(photo_set.model)
                .filter(photo_set.fk() == parent_id)
                .order_by(photo_set.model.sort_order.asc(), photo_set.model.id.asc())
                .first()
            )
            if next_photo is not None:
                next_photo.is_primary = True

        db.commit()
    except Exception:
        db.rollback()
        raise
