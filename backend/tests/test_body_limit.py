"""Giới hạn request body 6 MB cho /api/v1: chặn trước khi parse multipart và kiểm đăng nhập."""
import asyncio
import json

import pytest

from app.core.body_limit import MAX_BODY_BYTES
from app.main import app
from app.services.image_storage import MAX_IMAGE_BYTES, get_image_storage
from tests.db_support import CUSTOMER_ID, api_client, auth_header
from tests.fake_r2 import PNG_BYTES, fake_storage

UPLOADS = [
    ("PUT", "/api/v1/users/me/avatar"),
    ("POST", "/api/v1/facilities/1/photos"),
    ("POST", "/api/v1/courts/1/photos"),
]
CHUNK = b"\x00" * (64 * 1024)
PART_HEADER = (
    b'--bien\r\nContent-Disposition: form-data; name="file"; filename="a.png"\r\n'
    b"Content-Type: image/png\r\n\r\n"
)


@pytest.fixture(scope="module")
def client():
    yield from api_client()


@pytest.fixture
def storage():
    s = fake_storage()
    app.dependency_overrides[get_image_storage] = lambda: s
    yield s
    app.dependency_overrides.pop(get_image_storage, None)


def send_endless_upload(method, path, content_length=None):
    """
    Gọi thẳng ASGI app với phần file dài vô tận, không token.
    Trả (status, headers, json, số byte app đã nhận).
    """
    headers = [
        (b"host", b"testserver"),
        (b"origin", b"http://localhost:5173"),
        (b"content-type", b"multipart/form-data; boundary=bien"),
    ]
    if content_length is not None:
        headers.append((b"content-length", str(content_length).encode()))
    scope = {
        "type": "http", "asgi": {"version": "3.0"}, "http_version": "1.1", "method": method,
        "scheme": "http", "path": path, "raw_path": path.encode(), "root_path": "",
        "query_string": b"", "headers": headers, "client": ("test", 1), "server": ("testserver", 80),
    }
    consumed = 0
    sent = []

    async def receive():
        nonlocal consumed
        body = CHUNK if consumed else PART_HEADER
        consumed += len(body)
        assert consumed < 2 * MAX_BODY_BYTES, "App vẫn đọc tiếp sau khi vượt giới hạn"
        return {"type": "http.request", "body": body, "more_body": True}

    async def send(message):
        sent.append(message)

    asyncio.run(app(scope, receive, send))
    body = b"".join(m.get("body", b"") for m in sent[1:])
    return sent[0]["status"], dict(sent[0]["headers"]), json.loads(body), consumed


def assert_too_large(status, headers, body):
    message = "Dữ liệu gửi lên vượt quá giới hạn 6 MB."
    assert status == 413
    assert body == {
        "success": False,
        "error": {"code": "FILE_TOO_LARGE", "message": message, "details": None},
        "detail": message,
    }
    assert b"access-control-allow-origin" in headers


@pytest.mark.parametrize("method,path", UPLOADS)
def test_content_length_vuot_gioi_han_tra_413_khong_doc_body(method, path):
    status, headers, body, consumed = send_endless_upload(method, path, MAX_BODY_BYTES + 1)
    assert_too_large(status, headers, body)
    assert consumed == 0


@pytest.mark.parametrize("content_length", [None, 100], ids=["thieu", "khai_sai"])
@pytest.mark.parametrize("method,path", UPLOADS)
def test_dem_byte_thuc_nhan_khi_content_length_thieu_hoac_sai(method, path, content_length):
    status, headers, body, consumed = send_endless_upload(method, path, content_length)
    assert_too_large(status, headers, body)
    assert consumed <= MAX_BODY_BYTES + len(CHUNK)


def test_body_json_vuot_gioi_han_tra_413(client):
    res = client.post("/api/v1/auth/login", json={"email": "a" * MAX_BODY_BYTES, "password": "x"})
    assert res.status_code == 413
    assert res.json()["error"]["code"] == "FILE_TOO_LARGE"


@pytest.mark.parametrize("chunked", [False, True], ids=["co_content_length", "khong_content_length"])
def test_anh_dung_5_mb_van_tai_duoc(client, storage, chunked):
    image = PNG_BYTES + b"\x00" * (MAX_IMAGE_BYTES - len(PNG_BYTES))
    body = PART_HEADER + image + b"\r\n--bien--\r\n"
    res = client.put(
        "/api/v1/users/me/avatar",
        content=iter([body]) if chunked else body,
        headers={**auth_header(CUSTOMER_ID), "content-type": "multipart/form-data; boundary=bien"},
    )
    assert ("content-length" in res.request.headers) is not chunked
    assert res.status_code == 200, res.text
    assert storage.client.put_calls[0]["Body"] == image


def test_body_dung_gioi_han_khong_bi_chan(client):
    res = client.post(
        "/api/v1/auth/login", content=b" " * MAX_BODY_BYTES, headers={"content-type": "application/json"}
    )
    assert res.status_code == 422
