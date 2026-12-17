import logging
from typing import List, cast

from fastapi import APIRouter, Depends, File, UploadFile
from sqlalchemy.orm import Session

from app.api.deps import get_current_user, get_db
from app.models.user import User
from app.services.image_storage import R2Storage, get_image_storage, read_image, single_file

router = APIRouter()
logger = logging.getLogger(__name__)


# ==============================================================================
# 7.1 Tải lên hoặc thay ảnh đại diện (Tài khoản đã đăng nhập)
# ==============================================================================
@router.put("/users/me/avatar", summary="Tải lên hoặc thay ảnh đại diện")
def upload_my_avatar(
    file: List[UploadFile] = File(..., description="Đúng một tệp ảnh JPEG, PNG hoặc WebP, tối đa 5 MB"),
    current_user: User = Depends(get_current_user),
    storage: R2Storage = Depends(get_image_storage),
    db: Session = Depends(get_db),
):
    data, content_type = read_image(single_file(file))
    user_id = cast(int, current_user.id)

    new_url = storage.upload(data, content_type, "avatars")

    try:
        # Transaction mới, khóa dòng user để hai lần đổi avatar cùng lúc không bỏ sót object cũ
        db.rollback()
        db.query(User.id).filter(User.id == user_id).with_for_update().one()
        old_url = db.query(User.avatar_url).filter(User.id == user_id).scalar()
        db.query(User).filter(User.id == user_id).update(
            {User.avatar_url: new_url}, synchronize_session=False
        )
        db.commit()
    except Exception:
        db.rollback()
        storage.try_delete_url(new_url)
        raise

    # URL mới đã lưu: xóa ảnh cũ là bước dọn dẹp, lỗi chỉ ghi cảnh báo và vẫn trả 200
    if old_url and old_url != new_url and not storage.try_delete_url(old_url):
        logger.warning("Không xóa được avatar cũ của user %s: %s", user_id, old_url)

    return {
        "success": True,
        "message": "Cập nhật ảnh đại diện thành công.",
        "data": {"avatar_url": new_url},
    }
