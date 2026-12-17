"""
Lưu ảnh lên Cloudflare R2 qua API tương thích S3 (boto3). Hợp đồng: Epic 7 trong docs/api-endpoints.md.

- Loại ảnh xác định từ nội dung tệp (magic bytes), không tin đuôi file hay Content-Type client gửi.
- Tên object là UUID, không dùng tên file của người dùng.
- Thiếu cấu hình R2 thì get_image_storage trả 503 IMAGE_STORAGE_UNAVAILABLE, server vẫn khởi động.
- Test thay get_image_storage bằng R2Storage bọc client giả, CI không gọi R2 thật.
"""
import logging
import uuid
from functools import lru_cache
from typing import Any, List, Optional, Tuple

from fastapi import UploadFile, status

from app.core.config import settings
from app.core.exceptions import BusinessException

logger = logging.getLogger(__name__)

MAX_IMAGE_BYTES = 5 * 1024 * 1024  # 5.242.880 byte

# Loại ảnh được chấp nhận: MIME -> đuôi object
ALLOWED_IMAGE_TYPES = {
    "image/jpeg": "jpg",
    "image/png": "png",
    "image/webp": "webp",
}

# Object ảnh có tên UUID nên không bao giờ đổi nội dung, cho trình duyệt và CDN cache lâu
_CACHE_CONTROL = "public, max-age=31536000, immutable"


def detect_image_type(data: bytes) -> Optional[str]:
    """Trả MIME của ảnh JPEG, PNG hoặc WebP dựa trên chữ ký đầu tệp; None nếu không phải."""
    if data.startswith(b"\xff\xd8\xff"):
        return "image/jpeg"
    if data.startswith(b"\x89PNG\r\n\x1a\n"):
        return "image/png"
    if len(data) >= 12 and data[0:4] == b"RIFF" and data[8:12] == b"WEBP":
        return "image/webp"
    return None


def storage_unavailable(message: str = "Kho lưu ảnh tạm thời không khả dụng. Vui lòng thử lại sau.") -> BusinessException:
    return BusinessException(
        status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
        code="IMAGE_STORAGE_UNAVAILABLE",
        message=message,
    )


def single_file(files: List[UploadFile]) -> UploadFile:
    """Request phải có đúng một phần `file`; thiếu đã bị FastAPI chặn, nhiều phần trả 422."""
    if len(files) != 1:
        raise BusinessException(
            status_code=422,
            code="VALIDATION_ERROR",
            message="Dữ liệu gửi lên không hợp lệ.",
            details=[{"field": "file", "issue": "Phải gửi đúng một tệp ảnh trong trường file."}],
        )
    return files[0]


def read_image(upload: UploadFile) -> Tuple[bytes, str]:
    """
    Đọc tệp upload, kiểm dung lượng rồi loại ảnh. Trả (nội dung, MIME).
    Chỉ đọc tối đa MAX_IMAGE_BYTES + 1 byte để không nạp tệp quá lớn vào bộ nhớ.
    """
    upload.file.seek(0)
    data = upload.file.read(MAX_IMAGE_BYTES + 1)
    if len(data) > MAX_IMAGE_BYTES:
        raise BusinessException(
            status_code=413,
            code="FILE_TOO_LARGE",
            message="Tệp ảnh vượt quá giới hạn 5 MB.",
        )

    content_type = detect_image_type(data)
    if content_type is None:
        raise BusinessException(
            status_code=status.HTTP_415_UNSUPPORTED_MEDIA_TYPE,
            code="FILE_TYPE_INVALID",
            message="Chỉ chấp nhận ảnh JPEG, PNG hoặc WebP.",
        )
    return data, content_type


class R2Storage:
    """Thao tác object ảnh trên bucket R2. `client` là boto3 S3 client hoặc client giả có cùng phương thức."""

    def __init__(self, client: Any, bucket: str, public_url: str):
        self.client = client
        self.bucket = bucket
        self.public_url = public_url.rstrip("/")

    def upload(self, data: bytes, content_type: str, folder: str) -> str:
        """Tải ảnh lên `folder/<uuid>.<đuôi>` và trả URL công khai. Lỗi R2 thành 503."""
        key = f"{folder}/{uuid.uuid4()}.{ALLOWED_IMAGE_TYPES[content_type]}"
        try:
            self.client.put_object(
                Bucket=self.bucket,
                Key=key,
                Body=data,
                ContentType=content_type,
                CacheControl=_CACHE_CONTROL,
            )
        except Exception as exc:
            logger.error("Không tải được ảnh lên R2 (key=%s): %s", key, exc)
            raise storage_unavailable()
        return f"{self.public_url}/{key}"

    def key_from_url(self, url: Optional[str]) -> Optional[str]:
        """Lấy object key từ URL công khai; None nếu URL không nằm trên bucket này (ví dụ ảnh seed)."""
        if not url:
            return None
        prefix = self.public_url + "/"
        if not url.startswith(prefix):
            return None
        key = url[len(prefix):]
        return key or None

    def delete_url(self, url: Optional[str]) -> None:
        """
        Xóa object ứng với URL. Object đã vắng mặt được xem là đã xóa.
        URL ngoài bucket thì bỏ qua. Lỗi R2 khác thành 503.
        """
        key = self.key_from_url(url)
        if key is None:
            if url:
                logger.info("Bỏ qua xóa object vì URL không thuộc bucket R2: %s", url)
            return
        try:
            self.client.delete_object(Bucket=self.bucket, Key=key)
        except Exception as exc:
            if _is_not_found(exc):
                return
            logger.error("Không xóa được object R2 (key=%s): %s", key, exc)
            raise storage_unavailable()

    def try_delete_url(self, url: Optional[str]) -> bool:
        """Xóa nhưng không ném lỗi; dùng khi dọn object mồ côi. Trả False và ghi cảnh báo nếu thất bại."""
        try:
            self.delete_url(url)
            return True
        except Exception:
            logger.warning("Không dọn được object R2, object có thể còn trên bucket: %s", url)
            return False


def _is_not_found(exc: Exception) -> bool:
    response = getattr(exc, "response", None)
    if not isinstance(response, dict):
        return False
    code = str(response.get("Error", {}).get("Code", ""))
    http_status = response.get("ResponseMetadata", {}).get("HTTPStatusCode")
    return code in ("NoSuchKey", "404", "NotFound") or http_status == 404


@lru_cache(maxsize=4)
def _build_storage(access_key: str, secret_key: str, endpoint_url: str, bucket: str, public_url: str) -> R2Storage:
    import boto3
    from botocore.config import Config

    client = boto3.client(
        "s3",
        endpoint_url=endpoint_url,
        aws_access_key_id=access_key,
        aws_secret_access_key=secret_key,
        region_name="auto",
        config=Config(
            signature_version="s3v4",
            connect_timeout=5,
            read_timeout=30,
            retries={"max_attempts": 2, "mode": "standard"},
        ),
    )
    return R2Storage(client, bucket, public_url)


def get_image_storage() -> R2Storage:
    """Dependency trả kho ảnh R2. Thiếu bất kỳ biến cấu hình nào thì trả 503."""
    values = (
        settings.R2_ACCESS_KEY_ID,
        settings.R2_SECRET_ACCESS_KEY,
        settings.R2_ENDPOINT_URL,
        settings.R2_BUCKET,
        settings.R2_PUBLIC_URL,
    )
    if not all(v and v.strip() for v in values):
        logger.warning("Thiếu cấu hình Cloudflare R2 (R2_*), endpoint ảnh trả 503.")
        raise storage_unavailable("Chưa cấu hình kho lưu ảnh. Vui lòng liên hệ quản trị viên.")
    return _build_storage(*(v.strip() for v in values))  # type: ignore[union-attr]
