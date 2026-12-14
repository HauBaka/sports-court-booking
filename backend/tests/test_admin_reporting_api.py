from datetime import date, datetime, time, timedelta, timezone

import pytest

from app.api.v1.endpoints import admin as admin_endpoints
from app.models.booking import Booking
from app.models.facility import Court, Facility, Sport
from app.models.user import User, UserRole
from app.models.wallet import Wallet, WalletTransaction
from tests.db_support import ADMIN_ID, CUSTOMER_ID, FACILITY_A_ID, OWNER_A_ID, TestingSessionLocal, api_client, auth_header


SYSTEM_ID = 90
SYSTEM_WALLET, CUSTOMER_WALLET, OWNER_WALLET = 31, 32, 33
TRANSACTIONS_PATH = "/api/v1/admin/transactions"
DASHBOARD_PATH = "/api/v1/admin/dashboard"
DASHBOARD_NOW = datetime(2026, 12, 12, 17, tzinfo=timezone.utc)


@pytest.fixture
def client():
    yield from api_client()


@pytest.fixture
def reporting_wallets(client):
    with TestingSessionLocal.begin() as db:
        db.add(User(id=SYSTEM_ID, name="Hệ thống", email="system@example.com", phone="0900000090",
                    password_hash="unused", is_system=True))
        db.flush()
        db.add_all([
            Wallet(id=SYSTEM_WALLET, user_id=SYSTEM_ID, balance=0),
            Wallet(id=CUSTOMER_WALLET, user_id=CUSTOMER_ID, balance=261_000),
            Wallet(id=OWNER_WALLET, user_id=OWNER_A_ID, balance=46_000),
        ])


@pytest.fixture
def ledger(reporting_wallets):
    with TestingSessionLocal.begin() as db:
        db.add(Sport(id=1, name="Cầu lông"))
        db.flush()
        db.add(Court(id=1, facility_id=FACILITY_A_ID, sport_id=1, name="Sân 1", open_time=time(6), close_time=time(23)))
        db.flush()
        db.add(Booking(id=120, user_id=CUSTOMER_ID, court_id=1, play_date=date(2026, 12, 8),
                       start_at=datetime(2026, 12, 8, 17), total_amount=130_000, subtotal=130_000,
                       deposit_amount=39_000, status="COMPLETED"))
        db.flush()
        db.add_all([
            WalletTransaction(
                id=700, type="TOPUP", to_wallet_id=CUSTOMER_WALLET, amount=100_000, balance_after=100_000,
                created_by=ADMIN_ID, created_at=datetime(2026, 12, 7, 16, 59, 59),
            ),
            WalletTransaction(
                id=701, type="TOPUP", to_wallet_id=CUSTOMER_WALLET, amount=200_000, balance_after=300_000,
                created_by=ADMIN_ID, created_at=datetime(2026, 12, 7, 17),
            ),
            WalletTransaction(
                id=702, type="DEPOSIT", from_wallet_id=CUSTOMER_WALLET, to_wallet_id=SYSTEM_WALLET,
                amount=39_000, balance_after=261_000, related_booking_id=120, created_at=datetime(2026, 12, 8, 11),
            ),
            WalletTransaction(
                id=703, type="SETTLE", from_wallet_id=SYSTEM_WALLET, to_wallet_id=OWNER_WALLET,
                amount=39_000, balance_after=39_000, related_booking_id=120, created_at=datetime(2026, 12, 8, 11),
            ),
            WalletTransaction(
                id=704, type="TOPUP", to_wallet_id=OWNER_WALLET, amount=7_000, balance_after=46_000,
                created_by=ADMIN_ID, created_at=datetime(2026, 12, 8, 17),
            ),
        ])


def get_transactions(client, **params):
    return client.get(TRANSACTIONS_PATH, headers=auth_header(ADMIN_ID), params=params)


def test_admin_transactions_filter_by_wallet_holder_and_vietnam_day(client, ledger):
    response = get_transactions(client, user_id=CUSTOMER_ID, from_date="2026-12-08", to_date="2026-12-08")

    assert response.status_code == 200
    body = response.json()
    assert body["meta"] == {"page": 1, "limit": 10, "total": 2, "total_pages": 1}
    assert body["data"] == [
        {"id": 702, "user_id": CUSTOMER_ID, "user_name": "Khách hàng", "type": "DEPOSIT", "amount": 39_000,
         "balance_after": 261_000, "related_booking_id": 120, "created_by": None, "created_at": "2026-12-08T11:00:00Z"},
        {"id": 701, "user_id": CUSTOMER_ID, "user_name": "Khách hàng", "type": "TOPUP", "amount": 200_000,
         "balance_after": 300_000, "related_booking_id": None, "created_by": ADMIN_ID,
         "created_at": "2026-12-07T17:00:00Z"},
    ]

    owner = get_transactions(client, user_id=OWNER_A_ID, type="SETTLE", to_date="2026-12-08").json()["data"]
    assert [(tx["id"], tx["user_name"]) for tx in owner] == [(703, "Chủ sân A")]
    day = get_transactions(client, from_date="2026-12-08", to_date="2026-12-08").json()["data"]
    assert [tx["id"] for tx in day] == [703, 702, 701]


def test_admin_transactions_paginate_with_id_tiebreaker(client, ledger):
    body = get_transactions(client, page=2, limit=1).json()
    assert body["meta"] == {"page": 2, "limit": 1, "total": 5, "total_pages": 5}
    assert [tx["id"] for tx in body["data"]] == [703]

    body = get_transactions(client, page=3, limit=1).json()
    assert [tx["id"] for tx in body["data"]] == [702]


@pytest.mark.parametrize("user_id", [ADMIN_ID, SYSTEM_ID, 9999])
def test_admin_transactions_only_match_the_party_whose_balance_is_recorded(client, ledger, user_id):
    body = get_transactions(client, user_id=user_id).json()
    assert body["data"] == []
    assert body["meta"] == {"page": 1, "limit": 10, "total": 0, "total_pages": 0}


def test_admin_transactions_reject_reversed_dates(client):
    response = get_transactions(client, from_date="2026-12-09", to_date="2026-12-08")
    assert response.status_code == 400 and response.json()["error"]["code"] == "INVALID_REQUEST"


@pytest.mark.parametrize("params", [
    {"type": "TRANSFER"}, {"from_date": "2026-02-30"}, {"to_date": "2026-12-08T00:00:00"},
    {"from_date": "1796688000"}, {"user_id": 0}, {"page": 0}, {"limit": 101},
])
def test_admin_transactions_reject_invalid_parameters(client, params):
    response = get_transactions(client, **params)
    assert response.status_code == 422 and response.json()["error"]["code"] == "VALIDATION_ERROR"


@pytest.mark.parametrize("user_id", [CUSTOMER_ID, OWNER_A_ID])
def test_admin_transactions_require_admin(client, user_id):
    response = client.get(TRANSACTIONS_PATH, headers=auth_header(user_id))
    assert response.status_code == 403 and response.json()["error"]["code"] == "AUTH_FORBIDDEN"


def test_admin_dashboard_aggregates_by_vietnam_day(client, ledger, monkeypatch):
    monkeypatch.setattr(admin_endpoints, "_utc_now", lambda: DASHBOARD_NOW)
    with TestingSessionLocal.begin() as db:
        db.add_all([
            UserRole(user_id=OWNER_A_ID, role_id=1),
            UserRole(user_id=SYSTEM_ID, role_id=3),
        ])
        db.get(Facility, FACILITY_A_ID).is_active = False
        db.get(Wallet, SYSTEM_WALLET).balance = 39_000
        db.add_all([
            Booking(id=booking_id, user_id=CUSTOMER_ID, court_id=1, status=booking_status,
                    play_date=date(2026, 12, 14), start_at=datetime(2026, 12, 14, 18),
                    total_amount=130_000, subtotal=130_000, deposit_amount=39_000,
                    cancelled_at=datetime(2026, 12, 11) if booking_status == "CANCELLED" else None)
            for booking_id, booking_status in [(121, "DEPOSITED"), (122, "PENDING_DEPOSIT"), (123, "CANCELLED")]
        ])
        db.flush()
        cutoff = DASHBOARD_NOW.replace(tzinfo=None)
        db.add_all([
            WalletTransaction(
                id=698, type="TOPUP", to_wallet_id=CUSTOMER_WALLET, amount=5_000, balance_after=5_000,
                created_by=ADMIN_ID, created_at=datetime(2026, 12, 6, 16, 59, 59),
            ),
            WalletTransaction(
                id=699, type="TOPUP", to_wallet_id=CUSTOMER_WALLET, amount=2_000, balance_after=7_000,
                created_by=ADMIN_ID, created_at=datetime(2026, 12, 6, 17),
            ),
            WalletTransaction(
                id=705, type="DEPOSIT", from_wallet_id=CUSTOMER_WALLET, to_wallet_id=SYSTEM_WALLET,
                amount=39_000, balance_after=222_000, related_booking_id=121, created_at=cutoff,
            ),
            WalletTransaction(
                id=706, type="TOPUP", to_wallet_id=CUSTOMER_WALLET, amount=100_000, balance_after=322_000,
                created_by=ADMIN_ID, created_at=cutoff + timedelta(seconds=1),
            ),
        ])

    response = client.get(DASHBOARD_PATH, headers=auth_header(ADMIN_ID))
    assert response.status_code == 200, response.text
    assert response.json()["data"] == {
        "as_of": "2026-12-12T17:00:00Z",
        "users_by_role": {"customer": 2, "owner": 2, "admin": 1},
        "facility_count": 2,
        "bookings_by_status": {"PENDING_DEPOSIT": 1, "DEPOSITED": 1, "COMPLETED": 1, "CANCELLED": 1},
        "held_deposit_amount": 39_000,
        "total_topup_amount": 314_000,
        "daily_transactions": [
            {"date": "2026-12-07", "transaction_count": 2, "total_amount": 102_000},
            {"date": "2026-12-08", "transaction_count": 3, "total_amount": 278_000},
            {"date": "2026-12-09", "transaction_count": 1, "total_amount": 7_000},
            {"date": "2026-12-10", "transaction_count": 0, "total_amount": 0},
            {"date": "2026-12-11", "transaction_count": 0, "total_amount": 0},
            {"date": "2026-12-12", "transaction_count": 0, "total_amount": 0},
            {"date": "2026-12-13", "transaction_count": 1, "total_amount": 39_000},
        ],
    }


def test_admin_dashboard_fills_days_and_statuses_without_activity(client, reporting_wallets):
    response = client.get(DASHBOARD_PATH, headers=auth_header(ADMIN_ID))
    assert response.status_code == 200
    data = response.json()["data"]
    assert data["held_deposit_amount"] == data["total_topup_amount"] == 0
    assert data["bookings_by_status"] == dict.fromkeys(("PENDING_DEPOSIT", "DEPOSITED", "COMPLETED", "CANCELLED"), 0)
    assert len(data["daily_transactions"]) == 7
    assert all(day["total_amount"] == day["transaction_count"] == 0 for day in data["daily_transactions"])


def test_admin_dashboard_requires_system_wallet(client):
    response = client.get(DASHBOARD_PATH, headers=auth_header(ADMIN_ID))
    assert response.status_code == 404 and response.json()["error"]["code"] == "WALLET_NOT_FOUND"


@pytest.mark.parametrize("user_id", [CUSTOMER_ID, OWNER_A_ID])
def test_admin_dashboard_requires_admin(client, user_id):
    response = client.get(DASHBOARD_PATH, headers=auth_header(user_id))
    assert response.status_code == 403 and response.json()["error"]["code"] == "AUTH_FORBIDDEN"
