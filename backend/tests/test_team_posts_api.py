"""Ghép đội 6.1 đến 6.5 và bước 3b của 4.2, chạy trên SQLite.
SQLite bỏ qua FOR UPDATE nên ca duyệt đồng thời nằm ở tests_scenarios/ (MariaDB)."""
import asyncio
from datetime import date, datetime, time, timedelta
from types import SimpleNamespace

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from app import main
from app.api.deps import get_db
from app.api.v1.endpoints import bookings, team_posts
from app.core import database
from app.core.database import Base
from app.main import app
from app.models.booking import Booking, BookingSlot
from app.models.facility import Court, CourtSlot, Sport, TimeSlot
from app.models.team_post import TeamPost, TeamPostApplication
from app.models.user import User, UserRole
from app.models.wallet import Wallet
from app.services.team_post_service import close_started_posts
from tests.db_support import ADMIN_ID, CUSTOMER_ID, OWNER_A_ID, OWNER_B_ID, auth_header, seed_users_and_facilities

NOW = datetime(2026, 11, 9, 12, tzinfo=bookings.VN_TZ)
PLAY_DATE = date(2026, 11, 10)
START_AT = datetime.combine(PLAY_DATE, time(18))  # giờ chơi của BOOKING_ID (giờ VN), đơn còn lại 19:00
BASE_PATH = "/api/v1/team-posts"
SYSTEM_ID = 90
APPLICANT_A, APPLICANT_B, APPLICANT_C = 91, 92, 93
BOOKING_ID, OTHER_BOOKING_ID = 1, 2  # cả hai của CUSTOMER_ID, đã cọc


@pytest.fixture
def team_api(tmp_path, monkeypatch):
    engine = create_engine(f"sqlite:///{tmp_path / 'team_posts.db'}")
    sessions = sessionmaker(bind=engine, autoflush=False)
    Base.metadata.create_all(engine)
    with sessions() as db:
        seed_users_and_facilities(db)
        db.add(User(id=SYSTEM_ID, name="Hệ thống", email="system@example.com", phone="0900000090",
                    password_hash="unused", is_system=True))
        for user_id, name in ((APPLICANT_A, "Người A"), (APPLICANT_B, "Người B"), (APPLICANT_C, "Người C")):
            db.add(User(id=user_id, name=name, email=f"u{user_id}@example.com", phone=f"09000000{user_id}",
                        password_hash="unused"))
        db.add(Sport(id=1, name="Cầu lông"))
        db.add_all([TimeSlot(id=i, start_time=time(17 + i), end_time=time(18 + i), duration_minutes=60)
                    for i in (1, 2)])
        db.flush()
        db.add(Court(id=1, facility_id=1, sport_id=1, name="Sân 1", open_time=time(6), close_time=time(23)))
        db.flush()
        db.add_all([UserRole(user_id=user_id, role_id=1) for user_id in (APPLICANT_A, APPLICANT_B, APPLICANT_C)])
        db.add_all([
            Wallet(user_id=CUSTOMER_ID, balance=100_000),
            Wallet(user_id=OWNER_A_ID, balance=0),
            Wallet(user_id=SYSTEM_ID, balance=78_000),
        ])
        db.add_all([CourtSlot(court_id=1, time_slot_id=i, base_price=130_000, is_active=True) for i in (1, 2)])
        for booking_id in (BOOKING_ID, OTHER_BOOKING_ID):
            db.add(Booking(id=booking_id, user_id=CUSTOMER_ID, court_id=1, play_date=PLAY_DATE,
                           start_at=datetime.combine(PLAY_DATE, time(17 + booking_id)), status="DEPOSITED",
                           subtotal=130_000, total_amount=130_000, deposit_amount=39_000))
            db.add(BookingSlot(booking_id=booking_id, court_id=1, play_date=PLAY_DATE, time_slot_id=booking_id,
                               base_price=130_000, final_price=130_000))
        db.commit()

    def override_get_db():
        with sessions() as db:
            yield db

    monkeypatch.setitem(app.dependency_overrides, get_db, override_get_db)
    monkeypatch.setattr(bookings, "now_vn", lambda: NOW)
    monkeypatch.setattr(team_posts, "now_vn", lambda: NOW)
    try:
        with TestClient(app) as client:
            yield client, sessions
    finally:
        engine.dispose()


def create(client, user_id=CUSTOMER_ID, booking_id=BOOKING_ID, players_needed=2, title="Tìm bạn đánh đôi"):
    return client.post(BASE_PATH, headers=auth_header(user_id), json={
        "booking_id": booking_id, "title": title, "players_needed": players_needed,
    })


def new_post(client, **kwargs):
    response = create(client, **kwargs)
    assert response.status_code == 201, response.json()
    return response.json()["data"]["id"]


def apply(client, post_id, user_id=APPLICANT_A, message="Xin tham gia"):
    return client.post(f"{BASE_PATH}/{post_id}/applications", headers=auth_header(user_id), json={"message": message})


def new_application(client, post_id, user_id=APPLICANT_A):
    response = apply(client, post_id, user_id)
    assert response.status_code == 201, response.json()
    return response.json()["data"]["id"]


def review(client, post_id, app_id, new_status="ACCEPTED", user_id=CUSTOMER_ID):
    return client.patch(
        f"{BASE_PATH}/{post_id}/applications/{app_id}", headers=auth_header(user_id), json={"status": new_status},
    )


def list_applications(client, post_id, user_id=CUSTOMER_ID, **params):
    return client.get(f"{BASE_PATH}/{post_id}/applications", headers=auth_header(user_id), params=params)


def cancel_booking(client, booking_id=BOOKING_ID):
    return client.post(f"/api/v1/bookings/{booking_id}/cancel", headers=auth_header(CUSTOMER_ID),
                       json={"cancel_reason": "Bận việc"})


def assert_error(response, status_code, code):
    assert (response.status_code, response.json()["error"]["code"]) == (status_code, code), response.json()


def post_status(sessions, post_id):
    with sessions() as db:
        return db.get(TeamPost, post_id).status


def application_statuses(sessions, post_id):
    with sessions() as db:
        rows = db.query(TeamPostApplication).filter_by(post_id=post_id)
        return {row.user_id: row.status for row in rows}


# ----- 6.2 -----

def test_create_post(team_api):
    client, sessions = team_api
    response = create(client, title="  Tìm 2 bạn  ")
    assert response.status_code == 201
    post_id = response.json()["data"]["id"]
    assert response.json()["data"] == {
        "id": post_id, "user_id": CUSTOMER_ID, "booking_id": BOOKING_ID, "title": "Tìm 2 bạn",
        "players_needed": 2, "status": "OPEN",
    }
    assert post_status(sessions, post_id) == "OPEN"


def test_create_post_permissions(team_api):
    client, sessions = team_api
    assert_error(create(client, user_id=APPLICANT_A), 403, "AUTH_FORBIDDEN")  # đơn của người khác
    assert_error(create(client, user_id=OWNER_A_ID), 403, "AUTH_FORBIDDEN")  # đơn của người khác, dù là owner
    assert_error(create(client, user_id=ADMIN_ID), 403, "AUTH_FORBIDDEN")  # sai vai trò
    assert_error(create(client, booking_id=999), 404, "BOOKING_NOT_FOUND")
    assert_error(client.post(BASE_PATH, json={}), 401, "AUTH_UNAUTHORIZED")
    with sessions() as db:
        assert db.query(TeamPost).count() == 0


@pytest.mark.parametrize("booking_status", ["PENDING_DEPOSIT", "CANCELLED", "COMPLETED"])
def test_create_post_requires_deposited_booking(team_api, booking_status):
    client, sessions = team_api
    with sessions() as db:
        db.get(Booking, BOOKING_ID).status = booking_status
        db.commit()
    assert_error(create(client), 400, "BOOKING_NOT_DEPOSITED")
    with sessions() as db:
        assert db.query(TeamPost).count() == 0


@pytest.mark.parametrize("after_start", [timedelta(0), timedelta(hours=2)])
def test_create_post_rejects_started_booking(team_api, monkeypatch, after_start):
    client, sessions = team_api
    start_at = datetime.combine(PLAY_DATE, time(18), tzinfo=bookings.VN_TZ)
    monkeypatch.setattr(team_posts, "now_vn", lambda: start_at + after_start)
    assert_error(create(client), 400, "INVALID_BOOKING_TIME")
    with sessions() as db:
        assert db.query(TeamPost).count() == 0


def test_one_open_post_per_booking(team_api):
    client, sessions = team_api
    first = new_post(client)
    assert_error(create(client), 409, "TEAM_POST_ALREADY_EXISTS")
    assert create(client, booking_id=OTHER_BOOKING_ID).status_code == 201

    with sessions() as db:
        db.get(TeamPost, first).status = "CLOSED"
        db.commit()
    assert create(client).status_code == 201  # bài cũ đã đóng thì đăng được bài mới


@pytest.mark.parametrize(
    "override",
    [{"title": "   "}, {"title": "x" * 501}, {"players_needed": 0}, {"players_needed": 2**31}],
    ids=["blank-title", "long-title", "zero-players", "int-overflow"],
)
def test_create_post_validation(team_api, override):
    client, _ = team_api
    assert_error(create(client, **override), 422, "VALIDATION_ERROR")


# ----- 6.1 -----

def test_list_posts_is_public_with_booking_details(team_api):
    client, sessions = team_api
    post_id = new_post(client)
    review(client, post_id, new_application(client, post_id))
    new_application(client, post_id, APPLICANT_B)  # PENDING không được đếm
    with sessions() as db:
        db.get(TeamPost, post_id).created_at = datetime(2026, 11, 8, 9)
        db.commit()

    response = client.get(BASE_PATH)

    assert response.status_code == 200
    assert response.json()["data"] == [{
        "id": post_id, "user_id": CUSTOMER_ID, "author_name": "Khách hàng", "booking_id": BOOKING_ID,
        "facility_name": "Cơ sở A", "court_name": "Sân 1", "play_date": "2026-11-10",
        "start_at": "2026-11-10T11:00:00Z", "title": "Tìm bạn đánh đôi", "players_needed": 2,
        "accepted_count": 1, "status": "OPEN", "created_at": "2026-11-08T09:00:00Z",
    }]
    assert response.json()["meta"] == {"page": 1, "limit": 10, "total": 1, "total_pages": 1}


def test_list_posts_filters_sorts_and_paginates(team_api):
    client, sessions = team_api
    with sessions() as db:
        for post_id, (user_id, post_state, day) in enumerate(
            [(CUSTOMER_ID, "OPEN", 1), (APPLICANT_A, "OPEN", 3), (CUSTOMER_ID, "OPEN", 3),
             (CUSTOMER_ID, "CLOSED", 4), (APPLICANT_A, "CANCELLED", 5)], start=1,
        ):
            db.add(TeamPost(id=post_id, user_id=user_id, booking_id=BOOKING_ID, title="Bài", players_needed=1,
                            status=post_state, created_at=datetime(2026, 11, day)))
        db.commit()

    def ids(headers=None, **params):
        response = client.get(BASE_PATH, headers=headers, params=params)
        assert response.status_code == 200, response.json()
        return [post["id"] for post in response.json()["data"]]

    assert ids() == [3, 2, 1]  # mặc định OPEN, created_at rồi id giảm dần
    assert ids(status="CLOSED") == [4]
    assert ids(status="CANCELLED") == [5]
    assert ids(auth_header(CUSTOMER_ID), mine=True) == [3, 1]
    assert ids(auth_header(CUSTOMER_ID), mine=True, status="CLOSED") == [4]
    assert ids(auth_header(APPLICANT_B), mine=True) == []
    assert ids(page=2, limit=2) == [1]
    meta = client.get(BASE_PATH, params={"page": 2, "limit": 2}).json()["meta"]
    assert meta == {"page": 2, "limit": 2, "total": 3, "total_pages": 2}


def test_list_posts_auth_and_validation(team_api):
    client, _ = team_api
    assert_error(client.get(BASE_PATH, params={"mine": True}), 401, "AUTH_UNAUTHORIZED")
    assert client.get(BASE_PATH, headers={"Authorization": "Bearer sai"}).status_code == 200
    for params in ({"status": "DONE"}, {"page": 0}, {"limit": 101}):
        assert_error(client.get(BASE_PATH, params=params), 422, "VALIDATION_ERROR")


# ----- Owner dùng ghép đội như customer -----

def add_owner_booking(sessions, booking_id=3, user_id=OWNER_B_ID):
    """Đơn do owner đặt ở cơ sở khác (court 1 thuộc cơ sở của OWNER_A)."""
    with sessions() as db:
        db.add(Booking(id=booking_id, user_id=user_id, court_id=1, play_date=PLAY_DATE,
                       start_at=datetime.combine(PLAY_DATE, time(20)), status="DEPOSITED",
                       subtotal=130_000, total_amount=130_000, deposit_amount=39_000))
        db.commit()
    return booking_id


def test_owner_creates_post_for_own_booking_at_other_facility(team_api):
    client, sessions = team_api
    booking_id = add_owner_booking(sessions)
    response = create(client, user_id=OWNER_B_ID, booking_id=booking_id)
    assert response.status_code == 201, response.json()
    assert response.json()["data"]["user_id"] == OWNER_B_ID


def test_owner_applies_to_other_users_post(team_api):
    client, sessions = team_api
    post_id = new_post(client)
    response = apply(client, post_id, user_id=OWNER_B_ID)
    assert response.status_code == 201, response.json()
    assert application_statuses(sessions, post_id) == {OWNER_B_ID: "PENDING"}
    assert_error(apply(client, post_id, user_id=OWNER_B_ID), 409, "APPLICATION_ALREADY_EXISTS")


def test_owner_reviews_applicant_of_own_post(team_api):
    client, sessions = team_api
    booking_id = add_owner_booking(sessions)
    post_id = new_post(client, user_id=OWNER_B_ID, booking_id=booking_id)
    app_id = new_application(client, post_id)
    response = review(client, post_id, app_id, "ACCEPTED", user_id=OWNER_B_ID)
    assert response.status_code == 200, response.json()
    assert application_statuses(sessions, post_id) == {APPLICANT_A: "ACCEPTED"}
    # owner không phải chủ bài thì vẫn không được duyệt
    other_app = new_application(client, post_id, APPLICANT_B)
    assert_error(review(client, post_id, other_app, user_id=OWNER_A_ID), 403, "AUTH_FORBIDDEN")


# ----- 6.3 -----

def test_apply(team_api):
    client, _ = team_api
    post_id = new_post(client)
    response = apply(client, post_id)
    assert response.status_code == 201
    app_id = response.json()["data"]["id"]
    assert response.json()["data"] == {
        "id": app_id, "post_id": post_id, "user_id": APPLICANT_A, "status": "PENDING", "message": "Xin tham gia",
    }
    response = apply(client, post_id, APPLICANT_B, message=None)
    assert response.status_code == 201 and response.json()["data"]["message"] is None


def test_apply_rejections(team_api):
    client, sessions = team_api
    post_id = new_post(client)
    assert_error(apply(client, 999), 404, "TEAM_POST_NOT_FOUND")
    assert_error(apply(client, post_id, CUSTOMER_ID), 400, "CANNOT_APPLY_OWN_POST")
    assert_error(apply(client, post_id, ADMIN_ID), 403, "AUTH_FORBIDDEN")  # admin không dùng ghép đội

    app_id = new_application(client, post_id)
    assert_error(apply(client, post_id), 409, "APPLICATION_ALREADY_EXISTS")  # PENDING
    assert review(client, post_id, app_id).status_code == 200
    assert_error(apply(client, post_id), 409, "APPLICATION_ALREADY_EXISTS")  # ACCEPTED
    assert application_statuses(sessions, post_id) == {APPLICANT_A: "ACCEPTED"}


def test_apply_message_length_limit(team_api):
    client, sessions = team_api
    post_id = new_post(client)

    assert_error(apply(client, post_id, message="x" * 16_001), 422, "VALIDATION_ERROR")
    assert application_statuses(sessions, post_id) == {}

    longest = "🏸" * 16_000  # giới hạn tính theo ký tự, không theo byte
    response = apply(client, post_id, message=longest)
    assert response.status_code == 201
    with sessions() as db:
        assert db.query(TeamPostApplication).one().message == longest


@pytest.mark.parametrize("post_state", ["CLOSED", "CANCELLED"])
def test_apply_to_closed_post(team_api, post_state):
    client, sessions = team_api
    post_id = new_post(client)
    with sessions() as db:
        db.get(TeamPost, post_id).status = post_state
        db.commit()
    assert_error(apply(client, post_id), 400, "TEAM_POST_CLOSED")
    assert application_statuses(sessions, post_id) == {}


def test_rejected_application_can_be_sent_again(team_api):
    client, sessions = team_api
    post_id = new_post(client)
    app_id = new_application(client, post_id)
    assert review(client, post_id, app_id, "REJECTED").status_code == 200
    with sessions() as db:
        db.get(TeamPostApplication, app_id).created_at = datetime(2020, 1, 1)
        db.commit()

    response = apply(client, post_id, message="Cho mình thử lại")

    assert response.status_code == 201
    assert response.json()["data"]["id"] == app_id
    with sessions() as db:
        application = db.query(TeamPostApplication).one()
        assert (application.status, application.message) == ("PENDING", "Cho mình thử lại")
        assert application.created_at > datetime(2020, 1, 1)


# ----- 6.4 -----

def test_reject_keeps_post_open(team_api):
    client, sessions = team_api
    post_id = new_post(client, players_needed=1)
    app_id = new_application(client, post_id)
    response = review(client, post_id, app_id, "REJECTED")
    assert response.status_code == 200
    assert response.json()["data"] == {
        "id": app_id, "post_id": post_id, "user_id": APPLICANT_A, "status": "REJECTED",
    }
    assert post_status(sessions, post_id) == "OPEN"


def test_post_closes_when_enough_players(team_api):
    client, sessions = team_api
    post_id = new_post(client, players_needed=2)
    first = new_application(client, post_id, APPLICANT_A)
    second = new_application(client, post_id, APPLICANT_B)
    third = new_application(client, post_id, APPLICANT_C)

    assert review(client, post_id, first).status_code == 200
    assert post_status(sessions, post_id) == "OPEN"
    assert review(client, post_id, second).status_code == 200

    assert post_status(sessions, post_id) == "CLOSED"
    assert application_statuses(sessions, post_id) == {
        APPLICANT_A: "ACCEPTED", APPLICANT_B: "ACCEPTED", APPLICANT_C: "REJECTED",
    }
    assert_error(review(client, post_id, third), 400, "TEAM_POST_CLOSED")


def test_review_rejections(team_api):
    client, sessions = team_api
    post_id = new_post(client)
    other_post_id = new_post(client, booking_id=OTHER_BOOKING_ID)
    app_id = new_application(client, post_id)

    assert_error(review(client, 999, app_id), 404, "TEAM_POST_NOT_FOUND")
    assert_error(review(client, post_id, app_id, user_id=APPLICANT_A), 403, "AUTH_FORBIDDEN")
    assert_error(review(client, post_id, 999), 404, "APPLICATION_NOT_FOUND")
    assert_error(review(client, other_post_id, app_id), 404, "APPLICATION_NOT_FOUND")  # thuộc bài khác
    assert_error(review(client, post_id, app_id, "PENDING"), 422, "VALIDATION_ERROR")
    assert application_statuses(sessions, post_id) == {APPLICANT_A: "PENDING"}

    assert review(client, post_id, app_id).status_code == 200
    assert_error(review(client, post_id, app_id, "REJECTED"), 400, "APPLICATION_NOT_PENDING")
    assert application_statuses(sessions, post_id) == {APPLICANT_A: "ACCEPTED"}


# ----- 6.5 -----

def test_list_applications(team_api):
    client, sessions = team_api
    post_id = new_post(client)
    assert list_applications(client, post_id).json()["data"] == []

    first = new_application(client, post_id, APPLICANT_A)
    second = new_application(client, post_id, APPLICANT_B)
    review(client, post_id, first, "REJECTED")
    with sessions() as db:
        db.get(TeamPostApplication, first).created_at = datetime(2026, 11, 8, 10)
        db.get(TeamPostApplication, second).created_at = datetime(2026, 11, 8, 11)
        db.commit()

    response = list_applications(client, post_id)

    assert response.status_code == 200
    assert response.json()["data"] == [
        {"id": second, "user_id": APPLICANT_B, "name": "Người B", "message": "Xin tham gia",
         "status": "PENDING", "created_at": "2026-11-08T11:00:00Z"},
        {"id": first, "user_id": APPLICANT_A, "name": "Người A", "message": "Xin tham gia",
         "status": "REJECTED", "created_at": "2026-11-08T10:00:00Z"},
    ]
    page_two = list_applications(client, post_id, page=2, limit=1).json()
    assert [item["id"] for item in page_two["data"]] == [first]
    assert page_two["meta"] == {"page": 2, "limit": 1, "total": 2, "total_pages": 2}


def test_only_author_sees_applications(team_api):
    client, _ = team_api
    post_id = new_post(client)
    new_application(client, post_id)
    assert_error(list_applications(client, post_id, APPLICANT_A), 403, "AUTH_FORBIDDEN")
    assert_error(list_applications(client, 999), 404, "TEAM_POST_NOT_FOUND")
    assert_error(client.get(f"{BASE_PATH}/{post_id}/applications"), 401, "AUTH_UNAUTHORIZED")


# ----- Bước 3b của 4.2 -----

def test_cancelling_booking_cancels_open_post(team_api):
    client, sessions = team_api
    post_id = new_post(client, players_needed=3)
    accepted = new_application(client, post_id, APPLICANT_A)
    new_application(client, post_id, APPLICANT_B)
    review(client, post_id, accepted)
    other_post_id = new_post(client, booking_id=OTHER_BOOKING_ID)
    new_application(client, other_post_id, APPLICANT_C)

    response = cancel_booking(client)

    assert response.status_code == 200, response.json()
    assert post_status(sessions, post_id) == "CANCELLED"
    assert application_statuses(sessions, post_id) == {APPLICANT_A: "ACCEPTED", APPLICANT_B: "REJECTED"}
    assert post_status(sessions, other_post_id) == "OPEN"  # bài của đơn khác giữ nguyên
    assert application_statuses(sessions, other_post_id) == {APPLICANT_C: "PENDING"}
    assert_error(apply(client, post_id, APPLICANT_C), 400, "TEAM_POST_CLOSED")


def test_cancelling_booking_keeps_closed_post(team_api):
    client, sessions = team_api
    post_id = new_post(client, players_needed=1)
    review(client, post_id, new_application(client, post_id))

    assert cancel_booking(client).status_code == 200

    assert post_status(sessions, post_id) == "CLOSED"
    assert application_statuses(sessions, post_id) == {APPLICANT_A: "ACCEPTED"}


def test_failed_cancellation_keeps_post_open(team_api):
    client, sessions = team_api
    post_id = new_post(client)
    new_application(client, post_id)
    with sessions() as db:
        db.query(Wallet).filter_by(user_id=SYSTEM_ID).one().balance = 0  # hoàn cọc sẽ lỗi sau bước 3b
        db.commit()

    assert_error(cancel_booking(client), 402, "WALLET_INSUFFICIENT_BALANCE")

    with sessions() as db:
        assert db.get(Booking, BOOKING_ID).status == "DEPOSITED"
    assert post_status(sessions, post_id) == "OPEN"
    assert application_statuses(sessions, post_id) == {APPLICANT_A: "PENDING"}


# ----- Tự đóng bài khi đến giờ chơi -----

def set_now(monkeypatch, value):
    monkeypatch.setattr(team_posts, "now_vn", lambda: value.replace(tzinfo=bookings.VN_TZ))


@pytest.mark.parametrize("after_start", [timedelta(0), timedelta(hours=2)])
def test_apply_rejected_from_start_time(team_api, monkeypatch, after_start):
    client, sessions = team_api
    post_id = new_post(client)
    set_now(monkeypatch, START_AT + after_start)

    assert_error(apply(client, post_id), 400, "TEAM_POST_CLOSED")

    assert application_statuses(sessions, post_id) == {}


@pytest.mark.parametrize("new_status", ["ACCEPTED", "REJECTED"])
def test_review_rejected_from_start_time(team_api, monkeypatch, new_status):
    client, sessions = team_api
    post_id = new_post(client)
    app_id = new_application(client, post_id)
    set_now(monkeypatch, START_AT)

    assert_error(review(client, post_id, app_id, new_status), 400, "TEAM_POST_CLOSED")
    assert_error(review(client, post_id, app_id, user_id=APPLICANT_A), 403, "AUTH_FORBIDDEN")

    assert application_statuses(sessions, post_id) == {APPLICANT_A: "PENDING"}


def test_apply_and_review_allowed_just_before_start(team_api, monkeypatch):
    client, _ = team_api
    post_id = new_post(client)
    set_now(monkeypatch, START_AT - timedelta(seconds=1))

    assert review(client, post_id, new_application(client, post_id)).status_code == 200


def test_close_started_posts(team_api):
    client, sessions = team_api
    post_id = new_post(client, players_needed=3)
    review(client, post_id, new_application(client, post_id, APPLICANT_A))
    new_application(client, post_id, APPLICANT_B)
    later_post_id = new_post(client, booking_id=OTHER_BOOKING_ID)
    new_application(client, later_post_id, APPLICANT_C)
    with sessions() as db:
        db.add(TeamPost(id=50, user_id=CUSTOMER_ID, booking_id=BOOKING_ID, title="Đã hủy", players_needed=1,
                        status="CANCELLED"))
        db.commit()

    with sessions() as db:
        assert close_started_posts(db, START_AT - timedelta(seconds=1)) == 0
    assert post_status(sessions, post_id) == "OPEN"

    with sessions() as db:
        assert close_started_posts(db, START_AT) == 1

    assert post_status(sessions, post_id) == "CLOSED"
    assert application_statuses(sessions, post_id) == {APPLICANT_A: "ACCEPTED", APPLICANT_B: "REJECTED"}
    assert post_status(sessions, later_post_id) == "OPEN"  # chưa đến giờ chơi
    assert application_statuses(sessions, later_post_id) == {APPLICANT_C: "PENDING"}
    assert post_status(sessions, 50) == "CANCELLED"
    with sessions() as db:
        assert close_started_posts(db, START_AT) == 0


def test_background_worker_closes_posts_even_if_expire_holds_fails(team_api, monkeypatch):
    client, sessions = team_api
    post_id = new_post(client)
    new_application(client, post_id)
    with sessions() as db:
        db.get(Booking, BOOKING_ID).start_at = datetime(2020, 1, 1)  # tác vụ nền dùng giờ thật
        db.commit()
    sleeps = []

    async def one_cycle(seconds):
        sleeps.append(seconds)
        if len(sleeps) > 1:
            raise asyncio.CancelledError

    def broken_expire_holds(db):
        raise RuntimeError("lỗi giả lập")

    with monkeypatch.context() as patch:
        patch.setattr(main, "asyncio", SimpleNamespace(sleep=one_cycle, CancelledError=asyncio.CancelledError))
        patch.setattr(database, "SessionLocal", sessions)
        patch.setattr(bookings, "expire_holds_job", broken_expire_holds)
        asyncio.run(main.run_expire_holds_worker())

    assert post_status(sessions, post_id) == "CLOSED"
    assert application_statuses(sessions, post_id) == {APPLICANT_A: "REJECTED"}
