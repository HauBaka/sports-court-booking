import io
import re

import pytest
from fastapi import UploadFile

from app.core.config import settings
from app.core.exceptions import BusinessException
from app.services import image_storage
from app.services.image_storage import (
    MAX_IMAGE_BYTES,
    R2Storage,
    detect_image_type,
    get_image_storage,
    read_image,
)
from tests.fake_r2 import (
    BUCKET,
    JPEG_BYTES,
    PNG_BYTES,
    PUBLIC_URL,
    WEBP_BYTES,
    FakeS3Client,
    client_error,
    key_of,
)

R2_VARS = ["R2_ACCESS_KEY_ID", "R2_SECRET_ACCESS_KEY", "R2_ENDPOINT_URL", "R2_BUCKET", "R2_PUBLIC_URL"]
UUID_RE = r"[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}"


def upload_of(data: bytes, filename: str = "a.jpg", content_type: str = "image/jpeg") -> UploadFile:
    return UploadFile(file=io.BytesIO(data), filename=filename, headers={"content-type": content_type})  # type: ignore[arg-type]


class TestDetectImageType:
    @pytest.mark.parametrize(
        "data,expected",
        [(JPEG_BYTES, "image/jpeg"), (PNG_BYTES, "image/png"), (WEBP_BYTES, "image/webp")],
    )
    def test_nhan_dien_dung_loai_theo_noi_dung(self, data, expected):
        assert detect_image_type(data) == expected

    @pytest.mark.parametrize(
        "data",
        [
            b"",
            b"GIF89a" + b"\x00" * 20,
            b"%PDF-1.7\n",
            b"<?php echo 1; ?>",
            b"RIFF\x00\x00\x00\x00WAVEfmt ",  # RIFF nhưng không phải WebP
        ],
    )
    def test_tu_choi_noi_dung_khong_phai_anh_ho_tro(self, data):
        assert detect_image_type(data) is None


class TestReadImage:
    def test_doc_anh_hop_le_tra_noi_dung_va_mime(self):
        data, mime = read_image(upload_of(PNG_BYTES, "x.png", "image/png"))
        assert data == PNG_BYTES
        assert mime == "image/png"

    def test_khong_tin_duoi_file_va_content_type_cua_client(self):
        # Văn bản đổi đuôi thành .jpg và khai image/jpeg vẫn bị chặn
        with pytest.raises(BusinessException) as exc:
            read_image(upload_of(b"hello world, not an image", "photo.jpg", "image/jpeg"))
        assert exc.value.status_code == 415
        assert exc.value.code == "FILE_TYPE_INVALID"

    def test_mime_lay_tu_noi_dung_khi_client_khai_sai(self):
        _, mime = read_image(upload_of(WEBP_BYTES, "photo.png", "image/png"))
        assert mime == "image/webp"

    def test_dung_5_mb_van_hop_le(self):
        data = JPEG_BYTES + b"\x00" * (MAX_IMAGE_BYTES - len(JPEG_BYTES))
        out, _ = read_image(upload_of(data))
        assert len(out) == MAX_IMAGE_BYTES

    def test_vuot_5_mb_tra_file_too_large(self):
        data = JPEG_BYTES + b"\x00" * (MAX_IMAGE_BYTES + 1 - len(JPEG_BYTES))
        with pytest.raises(BusinessException) as exc:
            read_image(upload_of(data))
        assert exc.value.status_code == 413
        assert exc.value.code == "FILE_TOO_LARGE"


class TestR2Storage:
    def setup_method(self):
        self.client = FakeS3Client()
        self.storage = R2Storage(self.client, BUCKET, PUBLIC_URL + "/")

    def test_upload_dat_ten_uuid_va_tra_url_cong_khai(self):
        url = self.storage.upload(PNG_BYTES, "image/png", "courts")

        assert re.fullmatch(rf"{re.escape(PUBLIC_URL)}/courts/{UUID_RE}\.png", url)
        call = self.client.put_calls[0]
        assert call["Bucket"] == BUCKET
        assert call["Key"] == key_of(url)
        assert call["Body"] == PNG_BYTES
        assert call["ContentType"] == "image/png"

    def test_hai_lan_upload_co_ten_khac_nhau(self):
        a = self.storage.upload(JPEG_BYTES, "image/jpeg", "avatars")
        b = self.storage.upload(JPEG_BYTES, "image/jpeg", "avatars")
        assert a != b

    def test_upload_loi_r2_tra_503(self):
        self.client.put_error = client_error("InternalError", 500, "PutObject")
        with pytest.raises(BusinessException) as exc:
            self.storage.upload(PNG_BYTES, "image/png", "courts")
        assert exc.value.status_code == 503
        assert exc.value.code == "IMAGE_STORAGE_UNAVAILABLE"

    def test_xoa_object_theo_url(self):
        url = self.storage.upload(PNG_BYTES, "image/png", "courts")
        self.storage.delete_url(url)
        assert key_of(url) not in self.client.objects
        assert self.client.delete_calls == [key_of(url)]

    def test_object_da_vang_mat_xem_nhu_da_xoa(self):
        self.client.delete_error = client_error("NoSuchKey", 404, "DeleteObject")
        self.storage.delete_url(f"{PUBLIC_URL}/courts/x.png")  # không ném lỗi

    def test_xoa_loi_khac_tra_503(self):
        self.client.delete_error = client_error("AccessDenied", 403, "DeleteObject")
        with pytest.raises(BusinessException) as exc:
            self.storage.delete_url(f"{PUBLIC_URL}/courts/x.png")
        assert exc.value.status_code == 503
        assert exc.value.code == "IMAGE_STORAGE_UNAVAILABLE"

    def test_url_ngoai_bucket_khong_goi_r2(self):
        self.storage.delete_url("https://picsum.photos/seed/scb-court-1/800/600")
        self.storage.delete_url(None)
        assert self.client.delete_calls == []

    def test_try_delete_khong_nem_loi(self):
        self.client.delete_error = RuntimeError("network down")
        assert self.storage.try_delete_url(f"{PUBLIC_URL}/a/b.png") is False


class TestGetImageStorage:
    def test_thieu_cau_hinh_tra_503(self, monkeypatch):
        for name in R2_VARS:
            monkeypatch.setattr(settings, name, "x")
        monkeypatch.setattr(settings, "R2_BUCKET", None)
        with pytest.raises(BusinessException) as exc:
            get_image_storage()
        assert exc.value.status_code == 503
        assert exc.value.code == "IMAGE_STORAGE_UNAVAILABLE"

    def test_cau_hinh_rong_cung_tra_503(self, monkeypatch):
        for name in R2_VARS:
            monkeypatch.setattr(settings, name, "   ")
        with pytest.raises(BusinessException):
            get_image_storage()

    def test_du_cau_hinh_tao_client_boto3_khong_goi_mang(self, monkeypatch):
        image_storage._build_storage.cache_clear()
        monkeypatch.setattr(settings, "R2_ACCESS_KEY_ID", "test-key")
        monkeypatch.setattr(settings, "R2_SECRET_ACCESS_KEY", "test-secret")
        monkeypatch.setattr(settings, "R2_ENDPOINT_URL", "https://account.r2.cloudflarestorage.com")
        monkeypatch.setattr(settings, "R2_BUCKET", "bucket")
        monkeypatch.setattr(settings, "R2_PUBLIC_URL", "https://media.example.com/")
        try:
            storage = get_image_storage()
            assert storage.bucket == "bucket"
            assert storage.public_url == "https://media.example.com"
            assert storage.client.meta.endpoint_url == "https://account.r2.cloudflarestorage.com"
        finally:
            image_storage._build_storage.cache_clear()

    def test_config_mac_dinh_khong_co_gia_tri_that(self):
        from app.core.config import Settings

        for name in R2_VARS:
            assert Settings.model_fields[name].default is None
