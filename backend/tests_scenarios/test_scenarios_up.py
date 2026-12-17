"""Kịch bản ảnh đại diện, ảnh cơ sở, ảnh sân con (docs/test-scenarios.md mục 8, nhóm UP). Chạy trên CSDL vừa nạp seed.
Không gọi R2 thật: fixture fake_r2 thay boto3.client bằng kho giả trong bộ nhớ. Chạy lại phải nạp lại seed."""
import base64

import pytest

from .helpers import API, CUSTOMER_A, OWNER, OWNER2, auth, new_user, wait_for

PUBLIC_URL = "https://cdn.test"
PNG = base64.b64decode("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGOQz7YCAAFxAMXg2FLsAAAAAElFTkSuQmCC")
WEBP = base64.b64decode("UklGRjQAAABXRUJQVlA4ICgAAABwAQCdASoBAAEAAUAmJaACdAF1AAD+8iJdcXNkRR/8Wh/bz/g1tKAA")
GIF = base64.b64decode("R0lGODdhAQABAIEAAB9rOgAAAAAAAAAAACwAAAAAAQABAAAIBAABBAQAOw==")
JPEG = base64.b64decode(
    "/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgy"
    "PC4zNDL/2wBDAQkJCQwLDBgNDRgyIRwhMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjL/wAARCAABAAED"
    "ASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKB"
    "kaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZ"
    "mqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQF"
    "BgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5"
    "OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX"
    "2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwDjqKKK5DwT/9k=")
MAX_BYTES = 5 * 1024 * 1024  # 5.242.880 byte, hợp đồng Epic 7
FILES = {
    "anh.png": (PNG, "image/png"),
    "anh.jpg": (JPEG, "image/jpeg"),
    "anh.webp": (WEBP, "image/webp"),
    "anh.gif": (GIF, "image/gif"),
    "gia.png": (b"day khong phai anh\n", "image/png"),  # đuôi .png nhưng nội dung là văn bản
    "vua.jpg": (JPEG + b"\0" * (MAX_BYTES - len(JPEG)), "image/jpeg"),  # byte thừa sau EOI, ảnh vẫn mở được
    "lon.jpg": (JPEG + b"\0" * (MAX_BYTES + 1 - len(JPEG)), "image/jpeg"),
}


class FakeR2:
    """Kho object giả, đủ các hàm S3 hay dùng để tải lên và xóa."""

    def __init__(self):
        self.objects = {}

    def put_object(self, Bucket, Key, Body, **_):
        self.objects[Key] = Body if isinstance(Body, bytes) else Body.read()

    def upload_fileobj(self, Fileobj, Bucket, Key, ExtraArgs=None, **_):
        self.objects[Key] = Fileobj.read()

    def delete_object(self, Bucket, Key, **_):
        self.objects.pop(Key, None)

    def head_object(self, Bucket, Key, **_):
        if Key not in self.objects:
            raise KeyError(Key)
        return {"ContentLength": len(self.objects[Key])}

    def has(self, url):
        return url.removeprefix(PUBLIC_URL + "/") in self.objects


@pytest.fixture
def fake_r2(monkeypatch):
    """shortcut: giả ở boto3.client và biến R2_* của settings; chỉnh theo service thật khi SCB-297 merge (SCB-326)."""
    boto3 = pytest.importorskip("boto3")
    from app.core.config import settings

    for key, value in {"R2_ACCESS_KEY_ID": "test", "R2_SECRET_ACCESS_KEY": "test", "R2_ENDPOINT_URL": "https://r2.test",
                       "R2_BUCKET": "scb-test", "R2_PUBLIC_URL": PUBLIC_URL}.items():
        monkeypatch.setattr(settings, key, value, raising=False)
    from app.services import image_storage

    store = FakeR2()
    monkeypatch.setattr(boto3, "client", lambda *args, **kwargs: store)
    image_storage._build_storage.cache_clear()  # lru_cache giữ client của test trước, mỗi test cần kho giả riêng
    yield store
    image_storage._build_storage.cache_clear()


def upload(client, headers, path, name, method="post"):
    data, content_type = FILES[name]
    return getattr(client, method)(f"{API}{path}", headers=headers, files={"file": (name, data, content_type)})


def photos(client, path):
    return client.get(f"{API}{path}").json()["data"]["photos"]


def error_code(res):
    return res.json()["error"]["code"]


@wait_for("SCB-297", "SCB-298")
def test_up_01_anh_dai_dien(client, fake_r2):
    email, _ = new_user(client, "up01")
    headers = auth(client, email)
    me = lambda: client.get(f"{API}/auth/me", headers=headers).json()["data"]["avatar_url"]  # noqa: E731
    assert me() is None
    first = upload(client, headers, "/users/me/avatar", "anh.png", "put")
    assert first.status_code == 200, first.text
    url = first.json()["data"]["avatar_url"]
    assert url.startswith("https://")
    assert me() == url
    assert fake_r2.has(url)  # ảnh phải có trong kho trước, nếu không "không còn" bên dưới luôn đúng
    second = upload(client, headers, "/users/me/avatar", "anh.webp", "put")
    assert second.status_code == 200, second.text
    new_url = second.json()["data"]["avatar_url"]
    assert new_url != url
    assert fake_r2.has(new_url)
    assert me() == new_url
    assert not fake_r2.has(url)


@wait_for("SCB-297", "SCB-298")
def test_up_02_them_xoa_anh_co_so_va_san(client, fake_r2):
    # Cơ sở 2 chưa có ảnh nên thứ tự ảnh đầu kiểm được. Cơ sở 1, sân 1 đã có ảnh từ seed S5
    headers = auth(client, OWNER2)
    assert photos(client, "/facilities/2") == []
    res = upload(client, headers, "/facilities/2/photos", "anh.png")
    assert res.status_code == 201, res.text
    photo = res.json()["data"]
    assert (photo["facility_id"], photo["is_primary"], photo["sort_order"]) == (2, True, 0)
    assert fake_r2.has(photo["url"])
    res = upload(client, headers, "/facilities/2/photos", "anh.jpg")
    assert res.status_code == 201, res.text
    second = res.json()["data"]
    assert (second["is_primary"], second["sort_order"]) == (False, 1)
    assert fake_r2.has(second["url"])
    assert [p["id"] for p in photos(client, "/facilities/2")] == [photo["id"], second["id"]]
    assert client.delete(f"{API}/facilities/2/photos/{photo['id']}", headers=headers).status_code == 200
    left = photos(client, "/facilities/2")
    assert [(p["id"], p["is_primary"], p["sort_order"]) for p in left] == [(second["id"], True, 1)]
    assert not fake_r2.has(photo["url"])
    assert fake_r2.has(second["url"])
    assert client.delete(f"{API}/facilities/2/photos/{second['id']}", headers=headers).status_code == 200
    assert photos(client, "/facilities/2") == []
    assert not fake_r2.has(second["url"])

    headers = auth(client, OWNER)
    res = upload(client, headers, "/courts/1/photos", "anh.jpg")
    assert res.status_code == 201, res.text
    court_photo = res.json()["data"]
    assert court_photo["court_id"] == 1
    assert fake_r2.has(court_photo["url"])
    assert court_photo["id"] in [p["id"] for p in photos(client, "/courts/1")]
    assert client.delete(f"{API}/courts/1/photos/{court_photo['id']}", headers=headers).status_code == 200
    assert court_photo["id"] not in [p["id"] for p in photos(client, "/courts/1")]
    assert not fake_r2.has(court_photo["url"])


@wait_for("SCB-297", "SCB-298")
def test_up_03_sai_loai_tep(client, fake_r2):
    owner = auth(client, OWNER)
    count = len(photos(client, "/facilities/1"))
    email, _ = new_user(client, "up03")
    customer = auth(client, email)
    for headers, path, name, method in ((owner, "/facilities/1/photos", "gia.png", "post"),
                                        (owner, "/facilities/1/photos", "anh.gif", "post"),
                                        (customer, "/users/me/avatar", "gia.png", "put")):
        res = upload(client, headers, path, name, method)
        assert res.status_code == 415, f"{path} {name}"
        assert error_code(res) == "FILE_TYPE_INVALID"
    assert len(photos(client, "/facilities/1")) == count
    assert client.get(f"{API}/auth/me", headers=customer).json()["data"]["avatar_url"] is None
    assert fake_r2.objects == {}


@wait_for("SCB-297", "SCB-298")
def test_up_04_qua_dung_luong(client, fake_r2):
    headers = auth(client, OWNER)
    res = upload(client, headers, "/courts/3/photos", "lon.jpg")
    assert res.status_code == 413
    assert error_code(res) == "FILE_TOO_LARGE"
    res = upload(client, headers, "/courts/3/photos", "vua.jpg")
    assert res.status_code == 201, res.text
    assert len(photos(client, "/courts/3")) == 1


@wait_for("SCB-297", "SCB-298")
def test_up_05_qua_so_anh(client, fake_r2):
    headers = auth(client, OWNER2)
    for path, limit in (("/facilities/2", 10), ("/courts/4", 5)):
        for _ in range(limit):
            assert upload(client, headers, f"{path}/photos", "anh.png").status_code == 201
        res = upload(client, headers, f"{path}/photos", "anh.png")
        assert res.status_code == 409, path
        assert error_code(res) == "PHOTO_LIMIT_REACHED"
        assert len(photos(client, path)) == limit


@wait_for("SCB-297", "SCB-298")
def test_up_06_chu_co_so_khac(client, fake_r2):
    owner1, owner2, customer = auth(client, OWNER), auth(client, OWNER2), auth(client, CUSTOMER_A)
    p1 = upload(client, owner1, "/facilities/1/photos", "anh.png").json()["data"]["id"]
    denied = [
        upload(client, owner2, "/facilities/1/photos", "anh.png"),
        upload(client, owner2, "/courts/1/photos", "anh.png"),
        client.delete(f"{API}/facilities/1/photos/{p1}", headers=owner2),
        upload(client, customer, "/facilities/1/photos", "anh.png"),
    ]
    for res in denied:
        assert res.status_code == 403
        assert error_code(res) == "AUTH_FORBIDDEN"
    assert p1 in [p["id"] for p in photos(client, "/facilities/1")]

    p2 = upload(client, owner2, "/courts/5/photos", "anh.png").json()["data"]["id"]
    res = client.delete(f"{API}/courts/1/photos/{p2}", headers=owner1)
    assert res.status_code == 404
    assert error_code(res) == "RESOURCE_NOT_FOUND"
    assert p2 in [p["id"] for p in photos(client, "/courts/5")]
