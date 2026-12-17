"""Kịch bản Admin cấp tiền, xem giao dịch, dashboard (docs/test-scenarios.md mục 8, nhóm ADM).
Chạy trên CSDL vừa nạp seed. Mỗi ca dùng tài khoản mới hoặc khung giờ riêng của ngày V. Chạy lại phải nạp lại seed."""
from datetime import timedelta

from .helpers import (
    ADMIN, API, CUSTOMER_A, OWNER, auth, book, day_v, deposit, new_customer, new_user, scalar, system_balance,
    today_vn, wait_for,
)

V = day_v()


def admin_id():
    return scalar("SELECT id FROM users WHERE email = :e", e=ADMIN)


def user_id(email):
    return scalar("SELECT id FROM users WHERE email = :e", e=email)


def topup(client, uid, amount):
    return client.post(f"{API}/admin/wallet-topups", headers=auth(client, ADMIN), json={"user_id": uid, "amount": amount})


def transactions(client, **params):
    return client.get(f"{API}/admin/transactions", headers=auth(client, ADMIN), params={"limit": 100, **params})


def dashboard(client):
    res = client.get(f"{API}/admin/dashboard", headers=auth(client, ADMIN))
    assert res.status_code == 200, res.text
    return res.json()["data"]


def wallet_balance(client, email):
    return client.get(f"{API}/wallets/me", headers=auth(client, email)).json()["data"]["balance"]


def error_code(res):
    return res.json()["error"]["code"]


def today_row(data):
    return next(d for d in data["daily_transactions"] if d["date"] == today_vn().isoformat())


@wait_for("SCB-292", "SCB-293")
def test_adm_01_cap_tien_cho_khach(client):
    email, uid = new_user(client, "adm01")
    res = topup(client, uid, 200000)
    assert res.status_code == 200, res.text
    assert res.json()["data"]["granted_amount"] == 200000
    assert res.json()["data"]["new_balance"] == 200000
    assert wallet_balance(client, email) == 200000
    rows = transactions(client, user_id=uid).json()["data"]
    assert len(rows) == 1
    assert rows[0]["type"] == "TOPUP"
    assert rows[0]["amount"] == rows[0]["balance_after"] == 200000
    assert rows[0]["created_by"] == admin_id()
    assert rows[0]["related_booking_id"] is None


@wait_for("SCB-292")
def test_adm_02_cap_cho_chu_san_muc_toi_da(client):
    email, uid = new_user(client, "adm02", role="owner")
    res = topup(client, uid, 50000000)
    assert res.status_code == 200, res.text
    assert res.json()["data"]["new_balance"] == 50000000
    assert wallet_balance(client, email) == 50000000


@wait_for("SCB-292", "SCB-293", "SCB-294")
def test_adm_03_cap_cho_admin_hoac_he_thong(client):
    topups_before = transactions(client, type="TOPUP").json()["meta"]["total"]
    held_before = dashboard(client)["held_deposit_amount"]
    system_id = scalar("SELECT id FROM users WHERE is_system = true")
    for uid in (admin_id(), system_id):
        res = topup(client, uid, 200000)
        assert res.status_code == 422
        assert error_code(res) == "TOPUP_TARGET_INVALID"
    assert transactions(client, type="TOPUP").json()["meta"]["total"] == topups_before
    assert dashboard(client)["held_deposit_amount"] == held_before
    assert transactions(client, user_id=admin_id()).json()["data"] == []


@wait_for("SCB-292", "SCB-293")
def test_adm_04_cap_vuot_muc_toi_da(client):
    email, uid = new_user(client, "adm04")
    res = topup(client, uid, 50000001)
    assert res.status_code == 422
    assert error_code(res) == "TOPUP_AMOUNT_TOO_LARGE"
    assert wallet_balance(client, email) == 0
    assert transactions(client, user_id=uid).json()["data"] == []


@wait_for("SCB-293")
def test_adm_05_admin_xem_giao_dich(client):
    email = new_customer(client, 100000, "adm05")
    uid, headers = user_id(email), auth(client, email)
    booking_id = book(client, headers, 1, V, [6]).json()["data"]["booking_id"]
    assert deposit(client, headers, booking_id).status_code == 200

    rows = transactions(client, user_id=uid).json()["data"]
    assert [r["type"] for r in rows] == ["DEPOSIT", "TOPUP"]
    assert rows[0]["amount"] == 30000
    assert rows[0]["balance_after"] == 70000
    assert rows[0]["related_booking_id"] == booking_id
    assert rows[0]["created_by"] is None
    assert rows[1]["amount"] == rows[1]["balance_after"] == 100000
    assert rows[1]["created_by"] == admin_id()

    only_topup = transactions(client, user_id=uid, type="TOPUP").json()["data"]
    assert [r["type"] for r in only_topup] == ["TOPUP"]

    today, yesterday = today_vn().isoformat(), (today_vn() - timedelta(days=1)).isoformat()
    assert len(transactions(client, user_id=uid, from_date=today, to_date=today).json()["data"]) == 2
    empty = transactions(client, user_id=uid, from_date=yesterday, to_date=yesterday).json()
    assert empty["data"] == []
    assert empty["meta"]["total"] == empty["meta"]["total_pages"] == 0

    res = transactions(client, from_date=today, to_date=yesterday)
    assert res.status_code == 400
    assert error_code(res) == "INVALID_REQUEST"

    first = transactions(client, user_id=uid, limit=1, page=1).json()
    second = transactions(client, user_id=uid, limit=1, page=2).json()
    assert [r["type"] for r in first["data"]] == ["DEPOSIT"]
    assert [r["type"] for r in second["data"]] == ["TOPUP"]
    assert first["data"][0]["id"] != second["data"][0]["id"]
    assert first["meta"]["total"] == second["meta"]["total"] == 2
    assert first["meta"]["total_pages"] == second["meta"]["total_pages"] == 2


@wait_for("SCB-293", "SCB-294")
def test_adm_06_vai_tro_khac_bi_tu_choi(client):
    for email in (CUSTOMER_A, OWNER):
        headers = auth(client, email)
        for path in ("/admin/transactions", "/admin/dashboard"):
            res = client.get(f"{API}{path}", headers=headers)
            assert res.status_code == 403, f"{email} {path}"
            assert error_code(res) == "AUTH_FORBIDDEN"
    res = client.get(f"{API}/admin/dashboard")
    assert res.status_code == 401
    assert error_code(res) == "AUTH_UNAUTHORIZED"


@wait_for("SCB-294")
def test_adm_07_dashboard(client):
    first = dashboard(client)
    dates = [d["date"] for d in first["daily_transactions"]]
    assert len(dates) == 7
    assert dates == sorted(dates)
    assert dates[-1] == today_vn().isoformat()
    assert set(first["bookings_by_status"]) == {"PENDING_DEPOSIT", "DEPOSITED", "COMPLETED", "CANCELLED"}
    assert first["users_by_role"]["admin"] == 1
    assert first["held_deposit_amount"] == system_balance()

    email = new_customer(client, 100000, "adm07")
    second = dashboard(client)
    assert second["users_by_role"]["customer"] == first["users_by_role"]["customer"] + 1
    assert second["total_topup_amount"] == first["total_topup_amount"] + 100000
    assert today_row(second)["transaction_count"] == today_row(first)["transaction_count"] + 1
    assert today_row(second)["total_amount"] == today_row(first)["total_amount"] + 100000
    assert second["held_deposit_amount"] == first["held_deposit_amount"]

    headers = auth(client, email)
    booking_id = book(client, headers, 1, V, [7]).json()["data"]["booking_id"]
    assert deposit(client, headers, booking_id).status_code == 200
    third = dashboard(client)
    assert third["held_deposit_amount"] == second["held_deposit_amount"] + 30000
    assert third["bookings_by_status"]["DEPOSITED"] == second["bookings_by_status"]["DEPOSITED"] + 1
    assert today_row(third)["transaction_count"] == today_row(second)["transaction_count"] + 1
    assert today_row(third)["total_amount"] == today_row(second)["total_amount"] + 30000
    assert third["total_topup_amount"] == second["total_topup_amount"]
