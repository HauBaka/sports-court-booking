"""Client R2 giả có cùng phương thức boto3 S3 mà backend dùng. CI không gọi R2 thật."""
from typing import Dict, List, Optional

from botocore.exceptions import ClientError

from app.services.image_storage import R2Storage

PUBLIC_URL = "https://media.test"
BUCKET = "scb-test"

# Đầu tệp đủ để nhận diện từng loại ảnh theo nội dung
JPEG_BYTES = b"\xff\xd8\xff\xe0\x00\x10JFIF\x00" + b"\x00" * 64
PNG_BYTES = b"\x89PNG\r\n\x1a\n" + b"\x00\x00\x00\rIHDR" + b"\x00" * 64
WEBP_BYTES = b"RIFF\x24\x00\x00\x00WEBPVP8 " + b"\x00" * 64


def client_error(code: str, http_status: int, operation: str) -> ClientError:
    return ClientError(
        {"Error": {"Code": code, "Message": code}, "ResponseMetadata": {"HTTPStatusCode": http_status}},
        operation,
    )


class FakeS3Client:
    def __init__(self) -> None:
        self.objects: Dict[str, dict] = {}
        self.put_calls: List[dict] = []
        self.delete_calls: List[str] = []
        self.put_error: Optional[Exception] = None
        self.delete_error: Optional[Exception] = None

    def put_object(self, **kwargs) -> dict:
        self.put_calls.append(kwargs)
        if self.put_error is not None:
            raise self.put_error
        self.objects[kwargs["Key"]] = kwargs
        return {}

    def delete_object(self, Bucket: str, Key: str) -> dict:
        self.delete_calls.append(Key)
        if self.delete_error is not None:
            raise self.delete_error
        # Giống R2: xóa object không tồn tại vẫn thành công
        self.objects.pop(Key, None)
        return {}


def fake_storage() -> R2Storage:
    return R2Storage(FakeS3Client(), BUCKET, PUBLIC_URL)


def key_of(url: str) -> str:
    assert url.startswith(PUBLIC_URL + "/")
    return url[len(PUBLIC_URL) + 1:]
