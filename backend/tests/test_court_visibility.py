from datetime import datetime, time, timedelta

import pytest

from app.core.booking_time import VN_TZ
from app.core.security import create_access_token
from app.models.facility import Court, CourtSlot, Facility, Sport, TimeSlot
from tests.db_support import (
    ADMIN_ID,
    CUSTOMER_ID,
    FACILITY_A_ID,
    OWNER_A_ID,
    OWNER_B_ID,
    TestingSessionLocal,
    api_client,
    auth_header,
)


FACILITY_PATH = f"/api/v1/facilities/{FACILITY_A_ID}"
ACTIVE_COURT_ID = 101
PAUSED_COURT_ID = 102
COURT_PATH = f"/api/v1/courts/{PAUSED_COURT_ID}"


@pytest.fixture
def client():
    for test_client in api_client():
        with TestingSessionLocal.begin() as db:
            db.add(Sport(id=1, name="Cầu lông"))
            db.add(TimeSlot(id=1, start_time=time(10), end_time=time(11)))
            db.add_all([
                Court(id=ACTIVE_COURT_ID, facility_id=FACILITY_A_ID, sport_id=1, name="Sân 1",
                      open_time=time(7), close_time=time(22)),
                Court(id=PAUSED_COURT_ID, facility_id=FACILITY_A_ID, sport_id=1, name="Sân 2",
                      open_time=time(7), close_time=time(22), is_active=False),
            ])
            db.flush()
            db.add(CourtSlot(court_id=PAUSED_COURT_ID, time_slot_id=1, base_price=100_000))
        yield test_client


def assert_varies_by_authorization(response):
    vary_fields = {field.strip().lower() for field in response.headers.get("Vary", "").split(",")}
    assert "authorization" in vary_fields


def facility_courts(client, headers):
    detail = client.get(FACILITY_PATH, headers=headers)
    listed = client.get(f"{FACILITY_PATH}/courts", headers=headers)
    assert detail.status_code == listed.status_code == 200
    assert_varies_by_authorization(detail)
    assert_varies_by_authorization(listed)
    return detail.json()["data"]["courts"], listed.json()["data"]


def assert_paused_court_hidden(client, headers):
    for courts in facility_courts(client, headers):
        assert [court["id"] for court in courts] == [ACTIVE_COURT_ID]
    hidden = client.get(COURT_PATH, headers=headers)
    assert hidden.status_code == 404
    assert_varies_by_authorization(hidden)
    assert hidden.json()["error"]["code"] == "COURT_NOT_FOUND"
    assert client.get(f"/api/v1/courts/{ACTIVE_COURT_ID}", headers=headers).status_code == 200


def test_owner_can_read_and_reactivate_own_paused_court(client):
    owner = {**auth_header(OWNER_A_ID), "Origin": "https://app.example.com"}
    for courts in facility_courts(client, owner):
        assert [(court["id"], court["is_active"]) for court in courts] == [
            (ACTIVE_COURT_ID, True), (PAUSED_COURT_ID, False),
        ]
    detail = client.get(COURT_PATH, headers=owner)
    assert detail.status_code == 200
    assert_varies_by_authorization(detail)
    assert detail.json()["data"]["is_active"] is False

    reopened = client.patch(COURT_PATH, headers=owner, json={"is_active": True})
    assert reopened.status_code == 200
    assert client.get(COURT_PATH).json()["data"]["is_active"] is True


@pytest.mark.parametrize("user_id", [None, CUSTOMER_ID, OWNER_B_ID, ADMIN_ID],
                         ids=["guest", "customer", "other-owner", "admin"])
def test_paused_court_hidden_from_other_viewers(client, user_id):
    assert_paused_court_hidden(client, auth_header(user_id) if user_id is not None else {})


@pytest.mark.parametrize("kind", ["invalid", "expired"])
def test_invalid_optional_token_is_treated_as_guest(client, kind):
    token = "invalid-token"
    if kind == "expired":
        token = create_access_token({"sub": str(OWNER_A_ID)}, expires_delta=timedelta(minutes=-1))
    assert_paused_court_hidden(client, {"Authorization": f"Bearer {token}"})


def test_revoked_owner_token_is_treated_as_guest(client):
    owner = auth_header(OWNER_A_ID)
    assert client.post("/api/v1/auth/logout", headers=owner).status_code == 200
    assert_paused_court_hidden(client, owner)


def test_inactive_facility_is_still_hidden_from_owner(client):
    with TestingSessionLocal.begin() as db:
        db.get(Facility, FACILITY_A_ID).is_active = False

    owner = auth_header(OWNER_A_ID)
    for path in (FACILITY_PATH, f"{FACILITY_PATH}/courts", COURT_PATH):
        assert client.get(path, headers=owner).status_code == 404


def test_paused_court_stays_unavailable_for_slots_and_booking(client):
    date = (datetime.now(VN_TZ).date() + timedelta(days=1)).isoformat()
    slots = client.get(f"{COURT_PATH}/slots", params={"date": date}, headers=auth_header(OWNER_A_ID))
    booking = client.post("/api/v1/bookings", headers=auth_header(CUSTOMER_ID), json={
        "court_id": PAUSED_COURT_ID, "play_date": date, "time_slot_ids": [1],
    })
    for response in (slots, booking):
        assert response.status_code == 404
        assert response.json()["error"]["code"] == "COURT_NOT_FOUND"
