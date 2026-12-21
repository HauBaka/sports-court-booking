# pyright: reportGeneralTypeIssues=false, reportAttributeAccessIssue=false
"""Epic 7: avatar, ảnh cơ sở, ảnh sân con. R2 được thay bằng client giả trong tests/fake_r2.py."""
from datetime import time

import pytest
from sqlalchemy.orm import Session

from app.core.config import settings
from app.main import app
from app.models.facility import Court, CourtPhoto, FacilityPhoto, Sport
from app.models.user import User
from app.services import photo_service
from app.services.image_storage import MAX_IMAGE_BYTES, get_image_storage
from tests.db_support import (
    CUSTOMER_ID,
    FACILITY_A_ID,
    FACILITY_B_ID,
    OWNER_A_ID,
    OWNER_B_ID,
    TestingSessionLocal,
    api_client,
    auth_header,
)
from tests.fake_r2 import JPEG_BYTES, PNG_BYTES, PUBLIC_URL, WEBP_BYTES, client_error, fake_storage, key_of

COURT_A_ID = 11  # thuộc cơ sở A (chủ sân A)
COURT_B_ID = 21  # thuộc cơ sở B (chủ sân B)
MISSING_ID = 9999


@pytest.fixture(scope="module")
def client():
    gen = api_client()
    test_client = next(gen)
    db = TestingSessionLocal()
    db.add(Sport(id=1, name="Cầu lông"))
    db.add_all(
        [
            Court(id=COURT_A_ID, facility_id=FACILITY_A_ID, sport_id=1, name="Sân A1",
                  open_time=time(6, 0), close_time=time(22, 0), is_active=True),
            Court(id=COURT_B_ID, facility_id=FACILITY_B_ID, sport_id=1, name="Sân B1",
                  open_time=time(7, 0), close_time=time(21, 0), is_active=True),
        ]
    )
    db.commit()
    db.close()
    yield test_client
    try:
        next(gen)
    except StopIteration:
        pass


@pytest.fixture
def storage():
    """Kho ảnh giả mới cho mỗi test, dọn bảng ảnh và avatar để test độc lập."""
    db = TestingSessionLocal()
    db.query(FacilityPhoto).delete()
    db.query(CourtPhoto).delete()
    db.query(User).update({User.avatar_url: None})
    db.commit()
    db.close()

    s = fake_storage()
    app.dependency_overrides[get_image_storage] = lambda: s
    yield s
    app.dependency_overrides.pop(get_image_storage, None)


def files(data: bytes = PNG_BYTES, filename: str = "anh.png", content_type: str = "image/png"):
    return {"file": (filename, data, content_type)}


def error_code(res) -> str:
    return res.json()["error"]["code"]


def add_photo_rows(model, parent_column: str, parent_id: int, n: int, url_prefix: str = "https://picsum.photos/seed/x"):
    db = TestingSessionLocal()
    for i in range(n):
        row = model(url=f"{url_prefix}-{i}", is_primary=(i == 0), sort_order=i)
        setattr(row, parent_column, parent_id)
        db.add(row)
    db.commit()
    db.close()


def photo_rows(model, parent_column: str, parent_id: int):
    db = TestingSessionLocal()
    rows = (
        db.query(model)
        .filter(getattr(model, parent_column) == parent_id)
        .order_by(model.sort_order, model.id)
        .all()
    )
    out = [(r.id, r.url, bool(r.is_primary), r.sort_order) for r in rows]
    db.close()
    return out


def avatar_of(user_id: int):
    db = TestingSessionLocal()
    url = db.query(User.avatar_url).filter(User.id == user_id).scalar()
    db.close()
    return url


# ==============================================================================
# 7.1 Avatar
# ==============================================================================
class TestAvatar:
    URL = "/api/v1/users/me/avatar"

    def test_chua_dang_nhap_tra_401(self, client, storage):
        res = client.put(self.URL, files=files())
        assert res.status_code == 401
        assert storage.client.put_calls == []

    def test_tai_avatar_lan_dau(self, client, storage):
        res = client.put(self.URL, files=files(WEBP_BYTES, "me.webp", "image/webp"), headers=auth_header(CUSTOMER_ID))

        assert res.status_code == 200, res.text
        body = res.json()
        assert body["success"] is True
        assert body["message"] == "Cập nhật ảnh đại diện thành công."
        url = body["data"]["avatar_url"]
        assert url.startswith(f"{PUBLIC_URL}/avatars/") and url.endswith(".webp")
        assert key_of(url) in storage.client.objects
        assert avatar_of(CUSTOMER_ID) == url

        me = client.get("/api/v1/auth/me", headers=auth_header(CUSTOMER_ID)).json()
        assert me["data"]["avatar_url"] == url

    def test_me_tra_avatar_null_khi_chua_co(self, client, storage):
        me = client.get("/api/v1/auth/me", headers=auth_header(CUSTOMER_ID)).json()
        assert me["data"]["avatar_url"] is None

    def test_owner_cung_doi_duoc_avatar(self, client, storage):
        res = client.put(self.URL, files=files(), headers=auth_header(OWNER_A_ID))
        assert res.status_code == 200
        assert avatar_of(OWNER_A_ID) == res.json()["data"]["avatar_url"]
        assert avatar_of(CUSTOMER_ID) is None

    def test_doi_avatar_xoa_object_cu(self, client, storage):
        first = client.put(self.URL, files=files(), headers=auth_header(CUSTOMER_ID)).json()["data"]["avatar_url"]
        second = client.put(self.URL, files=files(JPEG_BYTES, "b.jpg", "image/jpeg"),
                            headers=auth_header(CUSTOMER_ID)).json()["data"]["avatar_url"]

        assert first != second
        assert key_of(first) not in storage.client.objects
        assert key_of(second) in storage.client.objects
        assert storage.client.delete_calls == [key_of(first)]
        assert avatar_of(CUSTOMER_ID) == second

    def test_xoa_avatar_cu_that_bai_van_tra_200(self, client, storage):
        first = client.put(self.URL, files=files(), headers=auth_header(CUSTOMER_ID)).json()["data"]["avatar_url"]
        storage.client.delete_error = client_error("InternalError", 500, "DeleteObject")

        res = client.put(self.URL, files=files(), headers=auth_header(CUSTOMER_ID))

        assert res.status_code == 200
        new_url = res.json()["data"]["avatar_url"]
        assert avatar_of(CUSTOMER_ID) == new_url
        assert key_of(first) in storage.client.objects  # object cũ còn lại, đã ghi cảnh báo

    def test_avatar_cu_ngoai_bucket_khong_goi_xoa(self, client, storage):
        db = TestingSessionLocal()
        db.query(User).filter(User.id == CUSTOMER_ID).update({User.avatar_url: "https://picsum.photos/seed/u4"})
        db.commit()
        db.close()

        res = client.put(self.URL, files=files(), headers=auth_header(CUSTOMER_ID))

        assert res.status_code == 200
        assert storage.client.delete_calls == []

    def test_ten_object_khong_dung_ten_file_nguoi_dung(self, client, storage):
        res = client.put(self.URL, files=files(PNG_BYTES, "../../evil.php", "application/x-php"),
                         headers=auth_header(CUSTOMER_ID))

        assert res.status_code == 200
        key = key_of(res.json()["data"]["avatar_url"])
        assert "evil" not in key and ".." not in key
        assert key.endswith(".png")

    def test_sai_loai_file_tra_415_va_giu_avatar_cu(self, client, storage):
        res = client.put(self.URL, files=files(b"not an image at all", "a.png", "image/png"),
                         headers=auth_header(CUSTOMER_ID))

        assert res.status_code == 415
        assert error_code(res) == "FILE_TYPE_INVALID"
        assert storage.client.put_calls == []
        assert avatar_of(CUSTOMER_ID) is None

    def test_qua_5_mb_tra_413(self, client, storage):
        big = PNG_BYTES + b"\x00" * (MAX_IMAGE_BYTES + 1 - len(PNG_BYTES))
        res = client.put(self.URL, files=files(big), headers=auth_header(CUSTOMER_ID))

        assert res.status_code == 413
        assert error_code(res) == "FILE_TOO_LARGE"
        assert storage.client.put_calls == []

    def test_thieu_file_tra_422(self, client, storage):
        res = client.put(self.URL, data={"other": "x"}, headers=auth_header(CUSTOMER_ID))
        assert res.status_code == 422
        assert error_code(res) == "VALIDATION_ERROR"

    def test_gui_hai_phan_file_tra_422(self, client, storage):
        res = client.put(
            self.URL,
            files=[("file", ("a.png", PNG_BYTES, "image/png")), ("file", ("b.png", PNG_BYTES, "image/png"))],
            headers=auth_header(CUSTOMER_ID),
        )
        assert res.status_code == 422
        assert error_code(res) == "VALIDATION_ERROR"
        assert storage.client.put_calls == []

    def test_r2_loi_khi_tai_len_tra_503_va_giu_avatar_cu(self, client, storage):
        storage.client.put_error = client_error("InternalError", 500, "PutObject")
        res = client.put(self.URL, files=files(), headers=auth_header(CUSTOMER_ID))

        assert res.status_code == 503
        assert error_code(res) == "IMAGE_STORAGE_UNAVAILABLE"
        assert avatar_of(CUSTOMER_ID) is None

    def test_thieu_cau_hinh_r2_tra_503(self, client, monkeypatch):
        app.dependency_overrides.pop(get_image_storage, None)
        monkeypatch.setattr(settings, "R2_ACCESS_KEY_ID", None)
        res = client.put(self.URL, files=files(), headers=auth_header(CUSTOMER_ID))

        assert res.status_code == 503
        assert error_code(res) == "IMAGE_STORAGE_UNAVAILABLE"


# ==============================================================================
# 7.2 / 7.3 Ảnh cơ sở
# ==============================================================================
def facility_photos_url(facility_id: int) -> str:
    return f"/api/v1/facilities/{facility_id}/photos"


class TestAddFacilityPhoto:
    def test_anh_dau_tien_la_anh_chinh_anh_sau_tang_sort_order(self, client, storage):
        first = client.post(facility_photos_url(FACILITY_A_ID), files=files(), headers=auth_header(OWNER_A_ID))
        second = client.post(facility_photos_url(FACILITY_A_ID), files=files(JPEG_BYTES, "b.jpg", "image/jpeg"),
                             headers=auth_header(OWNER_A_ID))

        assert first.status_code == 201, first.text
        body = first.json()
        assert body["message"] == "Thêm ảnh cơ sở thành công."
        data = body["data"]
        assert set(data) == {"id", "facility_id", "url", "is_primary", "sort_order"}
        assert data["facility_id"] == FACILITY_A_ID
        assert data["is_primary"] is True and data["sort_order"] == 0
        assert data["url"].startswith(f"{PUBLIC_URL}/facilities/") and data["url"].endswith(".png")
        assert key_of(data["url"]) in storage.client.objects

        d2 = second.json()["data"]
        assert d2["is_primary"] is False and d2["sort_order"] == 1
        assert d2["url"].endswith(".jpg")

    def test_sort_order_noi_tiep_max_hien_co(self, client, storage):
        db = TestingSessionLocal()
        db.add(FacilityPhoto(facility_id=FACILITY_A_ID, url="https://picsum.photos/a", is_primary=True, sort_order=7))
        db.commit()
        db.close()

        res = client.post(facility_photos_url(FACILITY_A_ID), files=files(), headers=auth_header(OWNER_A_ID))
        assert res.json()["data"]["sort_order"] == 8
        assert res.json()["data"]["is_primary"] is False

    def test_chu_co_so_khac_tra_403(self, client, storage):
        res = client.post(facility_photos_url(FACILITY_A_ID), files=files(), headers=auth_header(OWNER_B_ID))

        assert res.status_code == 403
        assert error_code(res) == "AUTH_FORBIDDEN"
        assert storage.client.put_calls == []
        assert photo_rows(FacilityPhoto, "facility_id", FACILITY_A_ID) == []

    def test_khach_hang_tra_403(self, client, storage):
        res = client.post(facility_photos_url(FACILITY_A_ID), files=files(), headers=auth_header(CUSTOMER_ID))
        assert res.status_code == 403
        assert error_code(res) == "AUTH_FORBIDDEN"

    def test_chua_dang_nhap_tra_401(self, client, storage):
        res = client.post(facility_photos_url(FACILITY_A_ID), files=files())
        assert res.status_code == 401

    def test_co_so_khong_ton_tai_tra_404(self, client, storage):
        res = client.post(facility_photos_url(MISSING_ID), files=files(), headers=auth_header(OWNER_A_ID))
        assert res.status_code == 404
        assert error_code(res) == "FACILITY_NOT_FOUND"

    def test_da_du_10_anh_tra_photo_limit_reached(self, client, storage):
        add_photo_rows(FacilityPhoto, "facility_id", FACILITY_A_ID, 10)

        res = client.post(facility_photos_url(FACILITY_A_ID), files=files(), headers=auth_header(OWNER_A_ID))

        assert res.status_code == 409
        assert error_code(res) == "PHOTO_LIMIT_REACHED"
        assert storage.client.put_calls == []
        assert len(photo_rows(FacilityPhoto, "facility_id", FACILITY_A_ID)) == 10

    def test_anh_thu_10_van_them_duoc(self, client, storage):
        add_photo_rows(FacilityPhoto, "facility_id", FACILITY_A_ID, 9)
        res = client.post(facility_photos_url(FACILITY_A_ID), files=files(), headers=auth_header(OWNER_A_ID))
        assert res.status_code == 201

    def test_sai_loai_file_tra_415(self, client, storage):
        res = client.post(facility_photos_url(FACILITY_A_ID), files=files(b"GIF89a....", "a.gif", "image/gif"),
                          headers=auth_header(OWNER_A_ID))

        assert res.status_code == 415
        assert error_code(res) == "FILE_TYPE_INVALID"
        assert photo_rows(FacilityPhoto, "facility_id", FACILITY_A_ID) == []

    def test_qua_5_mb_tra_413(self, client, storage):
        big = JPEG_BYTES + b"\x00" * (MAX_IMAGE_BYTES + 1 - len(JPEG_BYTES))
        res = client.post(facility_photos_url(FACILITY_A_ID), files=files(big, "a.jpg", "image/jpeg"),
                          headers=auth_header(OWNER_A_ID))
        assert res.status_code == 413
        assert error_code(res) == "FILE_TOO_LARGE"

    def test_ghi_metadata_loi_thi_don_object_vua_tai(self, client, storage, monkeypatch):
        def boom(*args, **kwargs):
            raise RuntimeError("db down")

        monkeypatch.setattr(photo_service, "_lock_parent", boom)
        no_raise_client = client.__class__(app, raise_server_exceptions=False)

        res = no_raise_client.post(facility_photos_url(FACILITY_A_ID), files=files(), headers=auth_header(OWNER_A_ID))

        assert res.status_code == 500
        assert len(storage.client.put_calls) == 1
        assert storage.client.objects == {}
        assert storage.client.delete_calls == [storage.client.put_calls[0]["Key"]]
        assert photo_rows(FacilityPhoto, "facility_id", FACILITY_A_ID) == []

    def test_loi_sau_khi_commit_khong_xoa_object_r2(self, client, storage, monkeypatch):
        # commit đã thành công thì bản ghi trỏ tới object này, không được dọn object dù bước sau lỗi
        def refresh_fails(self, *args, **kwargs):
            raise RuntimeError("refresh failed")

        monkeypatch.setattr(Session, "refresh", refresh_fails)
        no_raise_client = client.__class__(app, raise_server_exceptions=False)

        res = no_raise_client.post(facility_photos_url(FACILITY_A_ID), files=files(), headers=auth_header(OWNER_A_ID))

        assert res.status_code == 500
        key = storage.client.put_calls[0]["Key"]
        assert storage.client.delete_calls == []
        assert key in storage.client.objects
        rows = photo_rows(FacilityPhoto, "facility_id", FACILITY_A_ID)
        assert [r[1] for r in rows] == [f"{PUBLIC_URL}/{key}"]

    def test_r2_loi_tra_503_khong_ghi_csdl(self, client, storage):
        storage.client.put_error = client_error("InternalError", 500, "PutObject")
        res = client.post(facility_photos_url(FACILITY_A_ID), files=files(), headers=auth_header(OWNER_A_ID))

        assert res.status_code == 503
        assert error_code(res) == "IMAGE_STORAGE_UNAVAILABLE"
        assert photo_rows(FacilityPhoto, "facility_id", FACILITY_A_ID) == []


class TestFacilityTargetFromPath:
    """Cơ sở đích lấy từ path; query facility_id hoặc id không được đổi cơ sở."""

    @pytest.mark.parametrize("param", ["facility_id", "id"])
    def test_them_anh_query_khong_doi_co_so_dich(self, client, storage, param):
        # Chủ sân B gọi vào cơ sở A, chèn query trỏ sang cơ sở B của mình
        res = client.post(f"{facility_photos_url(FACILITY_A_ID)}?{param}={FACILITY_B_ID}",
                          files=files(), headers=auth_header(OWNER_B_ID))

        assert res.status_code == 403
        assert error_code(res) == "AUTH_FORBIDDEN"
        assert photo_rows(FacilityPhoto, "facility_id", FACILITY_B_ID) == []
        assert storage.client.put_calls == []

    @pytest.mark.parametrize("param", ["facility_id", "id"])
    def test_them_anh_vao_dung_co_so_tren_path(self, client, storage, param):
        res = client.post(f"{facility_photos_url(FACILITY_A_ID)}?{param}={FACILITY_B_ID}",
                          files=files(), headers=auth_header(OWNER_A_ID))

        assert res.status_code == 201
        assert res.json()["data"]["facility_id"] == FACILITY_A_ID
        assert len(photo_rows(FacilityPhoto, "facility_id", FACILITY_A_ID)) == 1
        assert photo_rows(FacilityPhoto, "facility_id", FACILITY_B_ID) == []

    @pytest.mark.parametrize("param", ["facility_id", "id"])
    def test_xoa_anh_query_khong_doi_co_so_dich(self, client, storage, param):
        add_photo_rows(FacilityPhoto, "facility_id", FACILITY_B_ID, 1)
        photo_id = photo_rows(FacilityPhoto, "facility_id", FACILITY_B_ID)[0][0]

        # Chủ sân A xóa qua đường dẫn cơ sở A của mình, query trỏ sang cơ sở B
        res = client.delete(f"{facility_photos_url(FACILITY_A_ID)}/{photo_id}?{param}={FACILITY_B_ID}",
                            headers=auth_header(OWNER_A_ID))

        assert res.status_code == 404
        assert error_code(res) == "RESOURCE_NOT_FOUND"
        assert len(photo_rows(FacilityPhoto, "facility_id", FACILITY_B_ID)) == 1

    @pytest.mark.parametrize("param", ["facility_id", "id"])
    def test_xoa_anh_chu_khac_dung_query_van_403(self, client, storage, param):
        add_photo_rows(FacilityPhoto, "facility_id", FACILITY_A_ID, 1)
        photo_id = photo_rows(FacilityPhoto, "facility_id", FACILITY_A_ID)[0][0]

        res = client.delete(f"{facility_photos_url(FACILITY_A_ID)}/{photo_id}?{param}={FACILITY_B_ID}",
                            headers=auth_header(OWNER_B_ID))

        assert res.status_code == 403
        assert len(photo_rows(FacilityPhoto, "facility_id", FACILITY_A_ID)) == 1


class TestFacilityDetailPhotos:
    def test_chi_tiet_co_so_tra_photos_theo_sort_order(self, client, storage):
        db = TestingSessionLocal()
        db.add_all(
            [
                FacilityPhoto(facility_id=FACILITY_A_ID, url="https://m/2", is_primary=False, sort_order=2),
                FacilityPhoto(facility_id=FACILITY_A_ID, url="https://m/0", is_primary=True, sort_order=0),
                FacilityPhoto(facility_id=FACILITY_B_ID, url="https://m/b", is_primary=True, sort_order=0),
            ]
        )
        db.commit()
        db.close()

        photos = client.get(f"/api/v1/facilities/{FACILITY_A_ID}").json()["data"]["photos"]

        assert [p["url"] for p in photos] == ["https://m/0", "https://m/2"]
        assert set(photos[0]) == {"id", "url", "is_primary", "sort_order"}

    def test_chua_co_anh_tra_mang_rong(self, client, storage):
        assert client.get(f"/api/v1/facilities/{FACILITY_A_ID}").json()["data"]["photos"] == []


class TestDeleteFacilityPhoto:
    def upload(self, client, n: int = 1):
        return [
            client.post(facility_photos_url(FACILITY_A_ID), files=files(), headers=auth_header(OWNER_A_ID)).json()["data"]
            for _ in range(n)
        ]

    def test_xoa_anh_xoa_ca_object_r2_va_ban_ghi(self, client, storage):
        photo = self.upload(client)[0]

        res = client.delete(f"{facility_photos_url(FACILITY_A_ID)}/{photo['id']}", headers=auth_header(OWNER_A_ID))

        assert res.status_code == 200
        assert res.json() == {"success": True, "message": "Xóa ảnh cơ sở thành công.", "data": None}
        assert key_of(photo["url"]) not in storage.client.objects
        assert photo_rows(FacilityPhoto, "facility_id", FACILITY_A_ID) == []

    def test_xoa_anh_chinh_chuyen_anh_chinh_sang_anh_dau_con_lai(self, client, storage):
        p0, p1, p2 = self.upload(client, 3)

        client.delete(f"{facility_photos_url(FACILITY_A_ID)}/{p0['id']}", headers=auth_header(OWNER_A_ID))

        rows = photo_rows(FacilityPhoto, "facility_id", FACILITY_A_ID)
        assert [(r[0], r[2], r[3]) for r in rows] == [(p1["id"], True, 1), (p2["id"], False, 2)]

    def test_xoa_anh_phu_giu_nguyen_anh_chinh(self, client, storage):
        p0, p1 = self.upload(client, 2)
        client.delete(f"{facility_photos_url(FACILITY_A_ID)}/{p1['id']}", headers=auth_header(OWNER_A_ID))

        rows = photo_rows(FacilityPhoto, "facility_id", FACILITY_A_ID)
        assert [(r[0], r[2]) for r in rows] == [(p0["id"], True)]

    def test_chu_co_so_khac_tra_403_va_khong_xoa(self, client, storage):
        photo = self.upload(client)[0]

        res = client.delete(f"{facility_photos_url(FACILITY_A_ID)}/{photo['id']}", headers=auth_header(OWNER_B_ID))

        assert res.status_code == 403
        assert error_code(res) == "AUTH_FORBIDDEN"
        assert key_of(photo["url"]) in storage.client.objects
        assert len(photo_rows(FacilityPhoto, "facility_id", FACILITY_A_ID)) == 1

    def test_anh_thuoc_co_so_khac_tra_404(self, client, storage):
        photo = self.upload(client)[0]

        # Chủ sân B xóa ảnh của cơ sở A qua đường dẫn cơ sở B
        res = client.delete(f"{facility_photos_url(FACILITY_B_ID)}/{photo['id']}", headers=auth_header(OWNER_B_ID))

        assert res.status_code == 404
        assert error_code(res) == "RESOURCE_NOT_FOUND"
        assert storage.client.delete_calls == []

    def test_anh_khong_ton_tai_tra_404(self, client, storage):
        res = client.delete(f"{facility_photos_url(FACILITY_A_ID)}/{MISSING_ID}", headers=auth_header(OWNER_A_ID))
        assert res.status_code == 404
        assert error_code(res) == "RESOURCE_NOT_FOUND"

    def test_co_so_khong_ton_tai_tra_404(self, client, storage):
        res = client.delete(f"{facility_photos_url(MISSING_ID)}/1", headers=auth_header(OWNER_A_ID))
        assert res.status_code == 404
        assert error_code(res) == "FACILITY_NOT_FOUND"

    def test_r2_loi_tra_503_giu_ban_ghi_roi_xoa_lai_thanh_cong(self, client, storage):
        photo = self.upload(client)[0]
        url = f"{facility_photos_url(FACILITY_A_ID)}/{photo['id']}"

        storage.client.delete_error = client_error("InternalError", 500, "DeleteObject")
        res = client.delete(url, headers=auth_header(OWNER_A_ID))
        assert res.status_code == 503
        assert error_code(res) == "IMAGE_STORAGE_UNAVAILABLE"
        assert len(photo_rows(FacilityPhoto, "facility_id", FACILITY_A_ID)) == 1

        # Lần xóa lại: object đã vắng mặt vẫn xem là đã xóa
        storage.client.delete_error = client_error("NoSuchKey", 404, "DeleteObject")
        res = client.delete(url, headers=auth_header(OWNER_A_ID))
        assert res.status_code == 200
        assert photo_rows(FacilityPhoto, "facility_id", FACILITY_A_ID) == []

    def test_anh_seed_ngoai_bucket_xoa_ban_ghi_khong_goi_r2(self, client, storage):
        add_photo_rows(FacilityPhoto, "facility_id", FACILITY_A_ID, 1)
        photo_id = photo_rows(FacilityPhoto, "facility_id", FACILITY_A_ID)[0][0]

        res = client.delete(f"{facility_photos_url(FACILITY_A_ID)}/{photo_id}", headers=auth_header(OWNER_A_ID))

        assert res.status_code == 200
        assert storage.client.delete_calls == []
        assert photo_rows(FacilityPhoto, "facility_id", FACILITY_A_ID) == []


# ==============================================================================
# 7.4 / 7.5 Ảnh sân con
# ==============================================================================
def court_photos_url(court_id: int) -> str:
    return f"/api/v1/courts/{court_id}/photos"


class TestAddCourtPhoto:
    def test_them_anh_san_con(self, client, storage):
        res = client.post(court_photos_url(COURT_A_ID), files=files(), headers=auth_header(OWNER_A_ID))
        second = client.post(court_photos_url(COURT_A_ID), files=files(), headers=auth_header(OWNER_A_ID))

        assert res.status_code == 201, res.text
        body = res.json()
        assert body["message"] == "Thêm ảnh sân con thành công."
        data = body["data"]
        assert set(data) == {"id", "court_id", "url", "is_primary", "sort_order"}
        assert data["court_id"] == COURT_A_ID
        assert data["is_primary"] is True and data["sort_order"] == 0
        assert data["url"].startswith(f"{PUBLIC_URL}/courts/")
        assert key_of(data["url"]) in storage.client.objects
        assert second.json()["data"]["is_primary"] is False and second.json()["data"]["sort_order"] == 1

    def test_chu_co_so_khac_tra_403(self, client, storage):
        res = client.post(court_photos_url(COURT_A_ID), files=files(), headers=auth_header(OWNER_B_ID))

        assert res.status_code == 403
        assert error_code(res) == "AUTH_FORBIDDEN"
        assert storage.client.put_calls == []

    def test_khach_hang_tra_403(self, client, storage):
        res = client.post(court_photos_url(COURT_A_ID), files=files(), headers=auth_header(CUSTOMER_ID))
        assert res.status_code == 403

    def test_san_khong_ton_tai_tra_404(self, client, storage):
        res = client.post(court_photos_url(MISSING_ID), files=files(), headers=auth_header(OWNER_A_ID))
        assert res.status_code == 404
        assert error_code(res) == "COURT_NOT_FOUND"

    def test_da_du_5_anh_tra_photo_limit_reached(self, client, storage):
        add_photo_rows(CourtPhoto, "court_id", COURT_A_ID, 5)

        res = client.post(court_photos_url(COURT_A_ID), files=files(), headers=auth_header(OWNER_A_ID))

        assert res.status_code == 409
        assert error_code(res) == "PHOTO_LIMIT_REACHED"
        assert storage.client.put_calls == []

    def test_gioi_han_tinh_rieng_tung_san(self, client, storage):
        add_photo_rows(CourtPhoto, "court_id", COURT_B_ID, 5)
        res = client.post(court_photos_url(COURT_A_ID), files=files(), headers=auth_header(OWNER_A_ID))
        assert res.status_code == 201

    def test_sai_loai_file_tra_415(self, client, storage):
        res = client.post(court_photos_url(COURT_A_ID), files=files(b"%PDF-1.7", "a.png", "image/png"),
                          headers=auth_header(OWNER_A_ID))
        assert res.status_code == 415
        assert error_code(res) == "FILE_TYPE_INVALID"

    def test_qua_5_mb_tra_413(self, client, storage):
        big = PNG_BYTES + b"\x00" * (MAX_IMAGE_BYTES + 1 - len(PNG_BYTES))
        res = client.post(court_photos_url(COURT_A_ID), files=files(big), headers=auth_header(OWNER_A_ID))
        assert res.status_code == 413
        assert error_code(res) == "FILE_TOO_LARGE"

    def test_chi_tiet_san_con_tra_photos(self, client, storage):
        photo = client.post(court_photos_url(COURT_A_ID), files=files(), headers=auth_header(OWNER_A_ID)).json()["data"]

        photos = client.get(f"/api/v1/courts/{COURT_A_ID}").json()["data"]["photos"]

        assert photos == [{"id": photo["id"], "url": photo["url"], "is_primary": True, "sort_order": 0}]


class TestDeleteCourtPhoto:
    def test_xoa_anh_san_con_xoa_ca_object_r2(self, client, storage):
        p0, p1 = [
            client.post(court_photos_url(COURT_A_ID), files=files(), headers=auth_header(OWNER_A_ID)).json()["data"]
            for _ in range(2)
        ]

        res = client.delete(f"{court_photos_url(COURT_A_ID)}/{p0['id']}", headers=auth_header(OWNER_A_ID))

        assert res.status_code == 200
        assert res.json()["message"] == "Xóa ảnh sân con thành công."
        assert key_of(p0["url"]) not in storage.client.objects
        rows = photo_rows(CourtPhoto, "court_id", COURT_A_ID)
        assert [(r[0], r[2], r[3]) for r in rows] == [(p1["id"], True, 1)]

    def test_chu_co_so_khac_tra_403(self, client, storage):
        photo = client.post(court_photos_url(COURT_A_ID), files=files(), headers=auth_header(OWNER_A_ID)).json()["data"]

        res = client.delete(f"{court_photos_url(COURT_A_ID)}/{photo['id']}", headers=auth_header(OWNER_B_ID))

        assert res.status_code == 403
        assert error_code(res) == "AUTH_FORBIDDEN"
        assert key_of(photo["url"]) in storage.client.objects

    def test_anh_thuoc_san_khac_tra_404(self, client, storage):
        add_photo_rows(CourtPhoto, "court_id", COURT_B_ID, 1)
        photo_id = photo_rows(CourtPhoto, "court_id", COURT_B_ID)[0][0]

        res = client.delete(f"{court_photos_url(COURT_A_ID)}/{photo_id}", headers=auth_header(OWNER_A_ID))

        assert res.status_code == 404
        assert error_code(res) == "RESOURCE_NOT_FOUND"
        assert len(photo_rows(CourtPhoto, "court_id", COURT_B_ID)) == 1

    def test_san_khong_ton_tai_tra_404(self, client, storage):
        res = client.delete(f"{court_photos_url(MISSING_ID)}/1", headers=auth_header(OWNER_A_ID))
        assert res.status_code == 404
        assert error_code(res) == "COURT_NOT_FOUND"

    def test_r2_loi_tra_503_va_giu_ban_ghi(self, client, storage):
        photo = client.post(court_photos_url(COURT_A_ID), files=files(), headers=auth_header(OWNER_A_ID)).json()["data"]
        storage.client.delete_error = client_error("AccessDenied", 403, "DeleteObject")

        res = client.delete(f"{court_photos_url(COURT_A_ID)}/{photo['id']}", headers=auth_header(OWNER_A_ID))

        assert res.status_code == 503
        assert error_code(res) == "IMAGE_STORAGE_UNAVAILABLE"
        assert len(photo_rows(CourtPhoto, "court_id", COURT_A_ID)) == 1


# ==============================================================================
# 2.1 cover_photo trong danh sách cơ sở
# ==============================================================================
def listed_covers(client) -> dict:
    res = client.get("/api/v1/facilities")
    assert res.status_code == 200
    return {f["id"]: f["cover_photo"] for f in res.json()["data"]}


def add_cover_rows(facility_id: int, rows: list):
    """rows: danh sách (url, is_primary, sort_order)."""
    db = TestingSessionLocal()
    db.add_all(
        [FacilityPhoto(facility_id=facility_id, url=u, is_primary=p, sort_order=o) for u, p, o in rows]
    )
    db.commit()
    db.close()


def test_list_cover_photo_with_and_without_photo(client, storage):
    add_cover_rows(FACILITY_A_ID, [("https://img.test/a.jpg", True, 0)])

    assert listed_covers(client) == {FACILITY_A_ID: "https://img.test/a.jpg", FACILITY_B_ID: None}


def test_list_cover_photo_picks_primary_among_many(client, storage):
    # Ảnh chính không đứng đầu theo sort_order, và mỗi cơ sở phải nhận đúng ảnh của mình
    add_cover_rows(
        FACILITY_A_ID,
        [
            ("https://img.test/a0.jpg", False, 0),
            ("https://img.test/a1.jpg", True, 1),
            ("https://img.test/a2.jpg", False, 2),
        ],
    )
    add_cover_rows(FACILITY_B_ID, [("https://img.test/b0.jpg", True, 0)])

    assert listed_covers(client) == {
        FACILITY_A_ID: "https://img.test/a1.jpg",
        FACILITY_B_ID: "https://img.test/b0.jpg",
    }


def test_list_cover_photo_falls_back_to_first_photo_without_primary(client, storage):
    add_cover_rows(
        FACILITY_A_ID,
        [("https://img.test/sau.jpg", False, 1), ("https://img.test/dau.jpg", False, 0)],
    )

    assert listed_covers(client)[FACILITY_A_ID] == "https://img.test/dau.jpg"
