"""Kịch bản AUTH-01..06, AUTH-15..17 (docs/test-scenarios.md mục 4). Chạy trên CSDL test đã nạp seed."""
import random
import uuid
from concurrent.futures import ThreadPoolExecutor

import pytest
from sqlalchemy import text

from app.core.database import engine
from .helpers import API, CUSTOMER_A, OTP_CODE, PASSWORD, login, register


def register_body(email, phone):
    return {"name": "Nguyễn Văn A", "email": email, "phone": phone, "password": PASSWORD, "role": "customer",
            "otp_code": OTP_CODE}


def request_otp(client, email, purpose="REGISTER"):
    return client.post(f"{API}/auth/otp", json={"email": email, "purpose": purpose})


def test_auth_01_dang_ky_thanh_cong_vi_so_du_0(client):
    # Email và số điện thoại ngẫu nhiên để chạy lại được trên cùng CSDL
    email = f"new.{uuid.uuid4().hex[:8]}@scb.vn"
    phone = "09" + "".join(random.choices("0123456789", k=8))
    res = register(client, email, phone)
    assert res.status_code == 201
    data = res.json()["data"]
    assert data["role"] == "customer"
    assert data["wallet_id"]
    assert data["balance"] == 0
    assert "password" not in res.text

    token = login(client, email).json()["data"]["access_token"]
    me = client.get(f"{API}/auth/me", headers={"Authorization": f"Bearer {token}"})
    assert me.json()["data"]["wallet"]["balance"] == 0


def test_auth_02_trung_email(client):
    assert request_otp(client, "customer.a@scb.vn").status_code == 409  # 1.5 cũng chặn email đã đăng ký
    res = client.post(f"{API}/auth/register", json=register_body("customer.a@scb.vn", "0900000011"))
    assert res.status_code == 409
    assert res.json()["error"]["code"] == "AUTH_EMAIL_EXISTS"


def test_auth_03_trung_so_dien_thoai(client):
    res = register(client, f"other.{uuid.uuid4().hex[:8]}@scb.vn", "0900000004")
    assert res.status_code == 409
    assert res.json()["error"]["code"] == "AUTH_PHONE_EXISTS"


def test_auth_04_sai_mat_khau(client):
    res = login(client, "customer.a@scb.vn", "SaiMatKhau123@")
    assert res.status_code == 401
    assert res.json()["error"]["code"] == "AUTH_INVALID_CREDENTIALS"
    assert "access_token" not in res.text


def test_auth_05_thieu_token(client):
    res = client.get(f"{API}/auth/me")
    assert res.status_code == 401
    assert res.json()["error"]["code"] == "AUTH_UNAUTHORIZED"


def test_auth_06_khach_goi_api_chu_san(client):
    token = login(client, "customer.a@scb.vn").json()["data"]["access_token"]
    body = {
        "name": "Cơ Sở Thử Quyền", "address": "1 Đường Thử, Quận 1", "city": "Hồ Chí Minh",
        "district": "Quận 1", "latitude": 10.77, "longitude": 106.7,
        "open_time": "06:00:00", "close_time": "23:00:00",
    }
    res = client.post(f"{API}/facilities", json=body, headers={"Authorization": f"Bearer {token}"})
    assert res.status_code == 403
    assert res.json()["error"]["code"] == "AUTH_FORBIDDEN"


def test_auth_07_dat_lai_mat_khau_voi_otp(client):
    """Đặt lại mật khẩu gỡ khóa đăng nhập, mật khẩu cũ trả 401 và mật khẩu mới đăng nhập được."""
    email = f"reset.{uuid.uuid4().hex[:8]}@scb.vn"
    phone = "09" + "".join(random.choices("0123456789", k=8))
    assert request_otp(client, email).status_code == 200
    assert client.post(f"{API}/auth/register", json=register_body(email, phone)).status_code == 201
    for _ in range(5):
        assert login(client, email, "SaiMatKhau123@").status_code == 401
    assert login(client, email, PASSWORD).status_code == 429

    # Vừa xin mã đăng ký nên phải qua 60 giây mới xin được mã đặt lại. Xóa dòng OTP để khỏi chờ.
    with engine.begin() as conn:
        conn.execute(text("DELETE FROM email_otps WHERE email = :e"), {"e": email})
    assert request_otp(client, email, "RESET_PASSWORD").status_code == 200
    new_password = "MatKhauMoi456#"
    res = client.post(f"{API}/auth/password/reset",
                      json={"email": email, "otp_code": OTP_CODE, "new_password": new_password})
    assert res.status_code == 200
    assert login(client, email, PASSWORD).status_code == 401
    assert login(client, email, new_password).status_code == 200


def test_auth_08_dang_ky_sai_otp_khong_tao_user(client):
    email = f"wrong.{uuid.uuid4().hex[:8]}@scb.vn"
    assert request_otp(client, email).status_code == 200
    body = register_body(email, "09" + "".join(random.choices("0123456789", k=8)))
    body["otp_code"] = "000000"
    res = client.post(f"{API}/auth/register", json=body)
    assert res.status_code == 400
    assert res.json()["error"]["code"] == "AUTH_OTP_INVALID"
    assert login(client, email).status_code == 401  # không có user nào được tạo


def test_auth_15_concurrent_login_failures_share_one_counter(client):
    email = f"scb335.{uuid.uuid4().hex}@example.com"

    def login_with_wrong_password(_):
        return login(client, email, "SaiMatKhau123@")

    try:
        with ThreadPoolExecutor(max_workers=6) as pool:
            responses = list(pool.map(login_with_wrong_password, range(6)))

        assert sorted(response.status_code for response in responses) == [401] * 5 + [429]
        blocked = next(response for response in responses if response.status_code == 429)
        assert blocked.json()["error"]["code"] == "AUTH_LOGIN_TOO_MANY_ATTEMPTS"
        assert 0 < int(blocked.headers["Retry-After"]) <= 900
    finally:
        with engine.begin() as conn:
            conn.execute(text("DELETE FROM login_attempts WHERE email = :email"), {"email": email})


def test_auth_16_dang_xuat_thu_hoi_token(client):
    """Đăng xuất xong, token đó gọi /auth/me trả 401 AUTH_TOKEN_INVALID. Token của phiên khác vẫn dùng được."""
    token = login(client, CUSTOMER_A).json()["data"]["access_token"]
    other = login(client, CUSTOMER_A).json()["data"]["access_token"]
    assert client.get(f"{API}/auth/me", headers={"Authorization": f"Bearer {token}"}).status_code == 200

    assert client.post(f"{API}/auth/logout", headers={"Authorization": f"Bearer {token}"}).status_code == 200

    res = client.get(f"{API}/auth/me", headers={"Authorization": f"Bearer {token}"})
    assert res.status_code == 401
    assert res.json()["error"]["code"] == "AUTH_TOKEN_INVALID"
    assert client.get(f"{API}/auth/me", headers={"Authorization": f"Bearer {other}"}).status_code == 200


def test_auth_17_dat_lai_mat_khau_thu_hoi_token_cu(client):
    email = f"revoke.{uuid.uuid4().hex[:8]}@scb.vn"
    phone = "09" + "".join(random.choices("0123456789", k=8))
    assert request_otp(client, email).status_code == 200
    assert client.post(f"{API}/auth/register", json=register_body(email, phone)).status_code == 201
    old_token = login(client, email).json()["data"]["access_token"]
    assert client.get(f"{API}/auth/me", headers={"Authorization": f"Bearer {old_token}"}).status_code == 200

    # Vừa xin mã đăng ký nên xóa dòng OTP để khỏi chờ 60 giây (giống AUTH-07).
    with engine.begin() as conn:
        conn.execute(text("DELETE FROM email_otps WHERE email = :e"), {"e": email})
    assert request_otp(client, email, "RESET_PASSWORD").status_code == 200
    new_password = "MatKhauMoi456#"
    res = client.post(f"{API}/auth/password/reset",
                      json={"email": email, "otp_code": OTP_CODE, "new_password": new_password})
    assert res.status_code == 200

    res = client.get(f"{API}/auth/me", headers={"Authorization": f"Bearer {old_token}"})
    assert res.status_code == 401
    assert res.json()["error"]["code"] == "AUTH_TOKEN_INVALID"
    new_token = login(client, email, new_password).json()["data"]["access_token"]
    assert client.get(f"{API}/auth/me", headers={"Authorization": f"Bearer {new_token}"}).status_code == 200
