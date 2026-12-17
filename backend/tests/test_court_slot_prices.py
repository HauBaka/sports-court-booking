from datetime import datetime, time, timedelta

import pytest

from app.core.booking_time import VN_TZ
from app.models.facility import Court, CourtSlot, Sport, TimeSlot
from tests.db_support import (
    ADMIN_ID,
    CUSTOMER_ID,
    OWNER_A_ID,
    OWNER_B_ID,
    TestingSessionLocal,
    api_client,
    auth_header,
)


COURT_A = 101
COURT_B = 102
PRICE_PATH = f"/api/v1/courts/{COURT_A}/slot-prices"
MAX_PRICE = 10_000_000


@pytest.fixture
def client():
    for test_client in api_client():
        with TestingSessionLocal.begin() as db:
            db.add(Sport(id=1, name="Cầu lông"))
            db.add_all([
                Court(id=COURT_A, facility_id=1, sport_id=1, name="Sân A", open_time=time(7), close_time=time(22)),
                Court(id=COURT_B, facility_id=2, sport_id=1, name="Sân B", open_time=time(7), close_time=time(22)),
            ])
            for slot_id, hour in enumerate(range(10, 14), start=1):
                db.add(TimeSlot(id=slot_id, start_time=time(hour), end_time=time(hour + 1)))
            db.flush()
            db.add_all([
                CourtSlot(court_id=COURT_A, time_slot_id=1, base_price=100_000),
                CourtSlot(court_id=COURT_A, time_slot_id=2, base_price=100_000),
                CourtSlot(court_id=COURT_A, time_slot_id=3, base_price=100_000, is_active=False),
                CourtSlot(court_id=COURT_B, time_slot_id=1, base_price=120_000),
                CourtSlot(court_id=COURT_B, time_slot_id=4, base_price=120_000),
            ])
        yield test_client


def test_owner_updates_only_selected_slot_prices(client):
    updates = [{"time_slot_id": 2, "base_price": MAX_PRICE}, {"time_slot_id": 1, "base_price": 0}]
    response = client.patch(PRICE_PATH, json=updates, headers=auth_header(OWNER_A_ID))
    assert response.status_code == 200, response.json()
    assert response.json()["data"] == {"court_id": COURT_A, "slots": updates}
    with TestingSessionLocal() as db:
        prices = {(slot.court_id, slot.time_slot_id): slot.base_price for slot in db.query(CourtSlot)}
        assert prices == {
            (COURT_A, 1): 0, (COURT_A, 2): MAX_PRICE, (COURT_A, 3): 100_000,
            (COURT_B, 1): 120_000, (COURT_B, 4): 120_000,
        }
        assert db.query(CourtSlot).filter_by(court_id=COURT_A, time_slot_id=3).one().is_active is False


def test_expanding_court_hours_uses_price_of_nearest_existing_slot(client):
    with TestingSessionLocal.begin() as db:
        court = db.get(Court, COURT_A)
        court.open_time = time(10)
        court.close_time = time(12)
        db.query(CourtSlot).filter_by(court_id=COURT_A, time_slot_id=3).delete()
        db.add_all([
            TimeSlot(id=5, start_time=time(8), end_time=time(9)),
            TimeSlot(id=6, start_time=time(9), end_time=time(10)),
        ])

    headers = auth_header(OWNER_A_ID)
    prices = [{"time_slot_id": 1, "base_price": 50_000}, {"time_slot_id": 2, "base_price": 130_000}]
    assert client.patch(PRICE_PATH, json=prices, headers=headers).status_code == 200
    updated = client.patch(f"/api/v1/courts/{COURT_A}", json={"open_time": "08:00:00", "close_time": "14:00:00"},
                           headers=headers)
    assert updated.status_code == 200, updated.json()

    with TestingSessionLocal() as db:
        slots = db.query(CourtSlot).filter_by(court_id=COURT_A, is_active=True)
        assert {slot.time_slot_id: slot.base_price for slot in slots} == {
            5: 50_000, 6: 50_000, 1: 50_000, 2: 130_000, 3: 130_000, 4: 130_000,
        }


@pytest.mark.parametrize(("user_id", "court_id", "expected"), [
    (None, COURT_A, 401), (CUSTOMER_ID, COURT_A, 403), (ADMIN_ID, COURT_A, 403),
    (OWNER_B_ID, COURT_A, 403), (OWNER_A_ID, 999, 404),
])
def test_patch_slot_prices_requires_facility_owner(client, user_id, court_id, expected):
    headers = auth_header(user_id) if user_id else {}
    response = client.patch(f"/api/v1/courts/{court_id}/slot-prices", headers=headers,
                            json=[{"time_slot_id": 1, "base_price": 150_000}])
    assert response.status_code == expected, response.json()


@pytest.mark.parametrize(("invalid_item", "field"), [
    ({"time_slot_id": 4, "base_price": 150_000}, "1.time_slot_id"),
    ({"time_slot_id": 999, "base_price": 150_000}, "1.time_slot_id"),
    ({"time_slot_id": 1, "base_price": 160_000}, "1.time_slot_id"),
    ({"time_slot_id": 2, "base_price": -1}, "1.base_price"),
    ({"time_slot_id": 2, "base_price": MAX_PRICE + 1}, "1.base_price"),
    ({"time_slot_id": 2, "base_price": 12.5}, "1.base_price"),
    ({"time_slot_id": 2, "base_price": True}, "1.base_price"),
])
def test_invalid_slot_price_batch_changes_nothing(client, invalid_item, field):
    updates = [{"time_slot_id": 1, "base_price": 140_000}, invalid_item]
    response = client.patch(PRICE_PATH, json=updates, headers=auth_header(OWNER_A_ID))
    assert response.status_code == 422, response.json()
    error = response.json()["error"]
    assert error["code"] == "VALIDATION_ERROR"
    assert error["details"][0]["field"] == field
    with TestingSessionLocal() as db:
        assert db.query(CourtSlot).filter_by(court_id=COURT_A, time_slot_id=1).one().base_price == 100_000


def test_slot_price_batch_requires_at_least_one_item(client):
    response = client.patch(PRICE_PATH, json=[], headers=auth_header(OWNER_A_ID))
    assert response.status_code == 422
    assert response.json()["error"]["code"] == "VALIDATION_ERROR"


def test_create_court_uses_same_price_ceiling(client):
    body = {"name": "Sân mới", "open_time": "10:00:00", "close_time": "12:00:00", "default_base_price": MAX_PRICE}
    headers = auth_header(OWNER_A_ID)
    accepted = client.post("/api/v1/facilities/1/courts", headers=headers, json=body)
    assert accepted.status_code == 201, accepted.json()
    rejected = client.post("/api/v1/facilities/1/courts", headers=headers,
                           json={**body, "default_base_price": MAX_PRICE + 1})
    assert rejected.status_code == 422
    assert rejected.json()["error"]["details"][0]["field"] == "default_base_price"


def test_changed_price_applies_to_new_bookings_and_keeps_existing_snapshot(client):
    play_date = datetime.now(VN_TZ).date() + timedelta(days=3)
    body = {"court_id": COURT_A, "play_date": play_date.isoformat(), "time_slot_ids": [1]}
    customer = auth_header(CUSTOMER_ID)
    existing = client.post("/api/v1/bookings", headers=customer, json=body)
    assert existing.status_code == 201, existing.json()
    booking_id = existing.json()["data"]["booking_id"]

    update = client.patch(PRICE_PATH, headers=auth_header(OWNER_A_ID), json=[{"time_slot_id": 1, "base_price": 140_000}])
    assert update.status_code == 200

    grid = client.get(f"/api/v1/courts/{COURT_A}/slots", params={"date": play_date.isoformat()})
    assert grid.status_code == 200
    assert grid.json()["data"]["slots"][0]["base_price"] == 140_000

    detail = client.get(f"/api/v1/bookings/{booking_id}", headers=customer)
    assert detail.status_code == 200
    original = detail.json()["data"]
    assert original["pricing_summary"]["total_amount"] == 100_000
    assert original["slots"][0]["base_price"] == original["slots"][0]["final_price"] == 100_000

    next_day = (play_date + timedelta(days=1)).isoformat()
    new_booking = client.post("/api/v1/bookings", headers=customer, json={**body, "play_date": next_day})
    assert new_booking.status_code == 201, new_booking.json()
    assert new_booking.json()["data"]["total_amount"] == 140_000
