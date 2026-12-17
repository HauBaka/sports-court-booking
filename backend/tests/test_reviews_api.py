# pyright: reportGeneralTypeIssues=false, reportAttributeAccessIssue=false
"""SCB-287: 3.8 tạo đánh giá, 2.14 danh sách đánh giá, avg_rating/review_count ở 2.1, 2.2 và review ở 3.6."""
import threading
from datetime import datetime, time

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, event
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import sessionmaker

from app.api.deps import get_db
from app.api.v1.endpoints import reviews as reviews_ep
from app.core.database import Base
from app.core.security import hash_password
from app.main import app
from app.models.booking import Booking
from app.models.facility import Court, Sport
from app.models.review import Review
from app.models.user import User, UserRole
from tests.db_support import (
    ADMIN_ID,
    CUSTOMER_ID,
    FACILITY_A_ID,
    FACILITY_B_ID,
    OWNER_A_ID,
    OWNER_B_ID,
    TestingSessionLocal,
    api_client,
    auth_header,
    seed_users_and_facilities,
)

OTHER_CUSTOMER_ID = 91
COURT_A, COURT_A_INACTIVE, COURT_B = 1, 2, 3
INACTIVE_FACILITY_ID = 5
PLAY_AT = datetime(2026, 12, 1, 17, 0)


def _seed_courts(db) -> None:
    pwd = hash_password("TestPass123@")
    db.add(User(id=OTHER_CUSTOMER_ID, name="Trần Ngọc Mai", email="other@scb.vn", phone="0900000091",
                password_hash=pwd))
    db.add(UserRole(user_id=OTHER_CUSTOMER_ID, role_id=1))
    db.add(Sport(id=1, name="Cầu lông"))
    for cid, fid, active in [(COURT_A, FACILITY_A_ID, True), (COURT_A_INACTIVE, FACILITY_A_ID, False),
                             (COURT_B, FACILITY_B_ID, True)]:
        db.add(Court(id=cid, facility_id=fid, sport_id=1, name=f"Sân {cid}",
                     open_time=time(6), close_time=time(23), is_active=active))
    db.commit()


@pytest.fixture(scope="module")
def client():
    gen = api_client()
    test_client = next(gen)
    db = TestingSessionLocal()
    _seed_courts(db)
    db.close()
    try:
        yield test_client
    finally:
        next(gen, None)


@pytest.fixture(autouse=True)
def clean(client):
    db = TestingSessionLocal()
    db.query(Review).delete(synchronize_session=False)
    db.query(Booking).delete(synchronize_session=False)
    db.commit()
    db.close()


def make_booking(user_id=CUSTOMER_ID, court_id=COURT_A, status="COMPLETED") -> int:
    db = TestingSessionLocal()
    booking = Booking(user_id=user_id, court_id=court_id, play_date=PLAY_AT.date(), start_at=PLAY_AT,
                      status=status, subtotal=100_000, total_amount=100_000, deposit_amount=30_000,
                      cancelled_at=PLAY_AT if status == "CANCELLED" else None)
    db.add(booking)
    db.commit()
    bid = booking.id
    db.close()
    return bid


def make_review(booking_id: int, rating: int, comment=None, created_at=None) -> int:
    db = TestingSessionLocal()
    review = Review(booking_id=booking_id, rating=rating, comment=comment,
                    created_at=created_at or datetime(2026, 12, 8, 13, 30))
    db.add(review)
    db.commit()
    rid = review.id
    db.close()
    return rid


def post_review(client, booking_id, body, user_id=CUSTOMER_ID):
    return client.post(f"/api/v1/bookings/{booking_id}/review", json=body, headers=auth_header(user_id))


def review_count_in_db() -> int:
    db = TestingSessionLocal()
    count = db.query(Review).count()
    db.close()
    return count


def error_code(res) -> str:
    return res.json()["error"]["code"]


# ==============================================================================
# 3.8 POST /bookings/{id}/review
# ==============================================================================
class TestCreateReview:
    def test_customer_reviews_completed_booking(self, client):
        bid = make_booking()
        res = post_review(client, bid, {"rating": 5, "comment": "  Sân sạch, ánh sáng tốt.  "})
        assert res.status_code == 201, res.text
        body = res.json()
        assert body["success"] is True
        assert body["message"] == "Gửi đánh giá thành công."
        data = body["data"]
        assert set(data) == {"id", "booking_id", "rating", "comment", "created_at"}
        assert data["booking_id"] == bid
        assert data["rating"] == 5
        assert data["comment"] == "Sân sạch, ánh sáng tốt."
        assert data["created_at"].endswith("Z")
        assert review_count_in_db() == 1

    @pytest.mark.parametrize("body", [{"rating": 4}, {"rating": 4, "comment": None}, {"rating": 4, "comment": "   "}])
    def test_empty_comment_saved_as_null(self, client, body):
        res = post_review(client, make_booking(), body)
        assert res.status_code == 201, res.text
        assert res.json()["data"]["comment"] is None

    def test_comment_limit_counted_after_strip(self, client):
        res = post_review(client, make_booking(), {"rating": 3, "comment": "  " + "a" * 1000 + "  "})
        assert res.status_code == 201, res.text
        res = post_review(client, make_booking(), {"rating": 3, "comment": "a" * 1001})
        assert res.status_code == 422
        assert error_code(res) == "VALIDATION_ERROR"

    def test_comment_wrong_type(self, client):
        res = post_review(client, make_booking(), {"rating": 3, "comment": 123})
        assert res.status_code == 422
        assert error_code(res) == "VALIDATION_ERROR"

    @pytest.mark.parametrize("status", ["PENDING_DEPOSIT", "DEPOSITED", "CANCELLED"])
    def test_booking_not_completed(self, client, status):
        res = post_review(client, make_booking(status=status), {"rating": 5})
        assert res.status_code == 400
        assert error_code(res) == "BOOKING_NOT_COMPLETED"
        assert review_count_in_db() == 0

    def test_other_customer_forbidden(self, client):
        res = post_review(client, make_booking(), {"rating": 5}, user_id=OTHER_CUSTOMER_ID)
        assert res.status_code == 403
        assert error_code(res) == "AUTH_FORBIDDEN"

    def test_facility_owner_cannot_review_customer_booking(self, client):
        res = post_review(client, make_booking(court_id=COURT_A), {"rating": 1}, user_id=OWNER_A_ID)
        assert res.status_code == 403
        assert error_code(res) == "AUTH_FORBIDDEN"

    def test_admin_cannot_review_others_booking(self, client):
        res = post_review(client, make_booking(), {"rating": 5}, user_id=ADMIN_ID)
        assert res.status_code == 403

    def test_admin_only_account_forbidden_even_on_own_booking(self, client):
        """3.8 chỉ cho customer hoặc owner: tài khoản chỉ có vai trò admin bị chặn dù đứng tên đơn."""
        bid = make_booking(user_id=ADMIN_ID)
        res = post_review(client, bid, {"rating": 5}, user_id=ADMIN_ID)
        assert res.status_code == 403
        assert error_code(res) == "AUTH_FORBIDDEN"
        assert review_count_in_db() == 0

    def test_other_integrity_error_not_mapped_to_conflict(self, client, monkeypatch):
        """Chỉ trùng uq_reviews_booking mới là 409. Lỗi ràng buộc khác (ở đây CHECK rating) được ném tiếp."""
        monkeypatch.setattr(reviews_ep, "is_valid_rating", lambda value: True)
        with pytest.raises(IntegrityError, match="chk_reviews_rating"):
            post_review(client, make_booking(), {"rating": 9})
        assert review_count_in_db() == 0
        # Session đã rollback: yêu cầu hợp lệ sau đó vẫn tạo được
        monkeypatch.undo()
        assert post_review(client, make_booking(), {"rating": 5}).status_code == 201

    def test_owner_reviews_own_booking_at_other_facility(self, client):
        """SCB-254: chủ sân B đặt sân ở cơ sở A rồi đánh giá đơn của chính mình."""
        bid = make_booking(user_id=OWNER_B_ID, court_id=COURT_A)
        res = post_review(client, bid, {"rating": 4, "comment": "Ổn"}, user_id=OWNER_B_ID)
        assert res.status_code == 201, res.text
        assert res.json()["data"]["booking_id"] == bid

    def test_booking_not_found(self, client):
        res = post_review(client, 999_999, {"rating": 5})
        assert res.status_code == 404
        assert error_code(res) == "BOOKING_NOT_FOUND"

    def test_requires_login(self, client):
        res = client.post(f"/api/v1/bookings/{make_booking()}/review", json={"rating": 5})
        assert res.status_code == 401

    def test_second_review_conflict(self, client):
        bid = make_booking()
        assert post_review(client, bid, {"rating": 5}).status_code == 201
        res = post_review(client, bid, {"rating": 1, "comment": "Đổi ý"})
        assert res.status_code == 409
        assert error_code(res) == "REVIEW_ALREADY_EXISTS"
        db = TestingSessionLocal()
        assert [r.rating for r in db.query(Review).all()] == [5]
        db.close()

    @pytest.mark.parametrize("rating", ["5", 5.0, 4.5, True, False, None, 0, 6, -1, [5], {"v": 5}])
    def test_rating_invalid(self, client, rating):
        res = post_review(client, make_booking(), {"rating": rating})
        assert res.status_code == 422
        assert error_code(res) == "RATING_INVALID"
        assert review_count_in_db() == 0

    @pytest.mark.parametrize("rating", [1, 5])
    def test_rating_bounds_accepted(self, client, rating):
        assert post_review(client, make_booking(), {"rating": rating}).status_code == 201

    def test_missing_rating_is_validation_error(self, client):
        res = post_review(client, make_booking(), {"comment": "Thiếu điểm"})
        assert res.status_code == 422
        assert error_code(res) == "VALIDATION_ERROR"


def test_concurrent_reviews_only_one_created(tmp_path):
    """Hai yêu cầu cùng lúc cho một đơn: UNIQUE (booking_id) chặn, một bên 201, bên kia 409.
    Dùng SQLite file để mỗi yêu cầu có kết nối riêng, chạy thật trên 2 luồng."""
    engine = create_engine(
        f"sqlite:///{tmp_path / 'race.db'}", connect_args={"check_same_thread": False, "timeout": 30}
    )
    Base.metadata.create_all(bind=engine)
    Session = sessionmaker(autocommit=False, autoflush=False, bind=engine)
    db = Session()
    seed_users_and_facilities(db)
    _seed_courts(db)
    booking = Booking(user_id=CUSTOMER_ID, court_id=COURT_A, play_date=PLAY_AT.date(), start_at=PLAY_AT,
                      status="COMPLETED", subtotal=100_000, total_amount=100_000, deposit_amount=30_000)
    db.add(booking)
    db.commit()
    bid = booking.id
    db.close()

    # Cả hai yêu cầu đều qua bước kiểm tra trạng thái rồi mới chèn: chờ nhau ngay trước INSERT reviews.
    barrier = threading.Barrier(2, timeout=10)

    @event.listens_for(engine, "before_cursor_execute")
    def _wait_before_insert(conn, cursor, statement, params, context, executemany):
        if statement.lstrip().upper().startswith("INSERT INTO REVIEWS"):
            barrier.wait()

    def _get_db():
        session = Session()
        try:
            yield session
        finally:
            session.close()

    previous = app.dependency_overrides.get(get_db)
    app.dependency_overrides[get_db] = _get_db
    statuses = []
    try:
        test_client = TestClient(app)

        def _send(rating):
            res = test_client.post(f"/api/v1/bookings/{bid}/review", json={"rating": rating},
                                   headers=auth_header(CUSTOMER_ID))
            statuses.append((res.status_code, res.json().get("error", {}).get("code")))

        threads = [threading.Thread(target=_send, args=(r,)) for r in (5, 4)]
        for t in threads:
            t.start()
        for t in threads:
            t.join(timeout=30)
    finally:
        if previous is None:
            app.dependency_overrides.pop(get_db, None)
        else:
            app.dependency_overrides[get_db] = previous

    assert sorted(statuses) == [(201, None), (409, "REVIEW_ALREADY_EXISTS")]
    db = Session()
    assert db.query(Review).filter(Review.booking_id == bid).count() == 1
    db.close()
    engine.dispose()


# ==============================================================================
# 2.14 GET /facilities/{id}/reviews
# ==============================================================================
class TestListFacilityReviews:
    def _seed_three(self):
        """Ba đánh giá 5, 4, 4 ở cơ sở A (một ở sân đã ngưng) và một đánh giá ở cơ sở B."""
        b1 = make_booking(user_id=CUSTOMER_ID)
        b2 = make_booking(user_id=OTHER_CUSTOMER_ID)
        b3 = make_booking(user_id=OWNER_B_ID, court_id=COURT_A_INACTIVE)
        b4 = make_booking(user_id=CUSTOMER_ID, court_id=COURT_B)
        r3 = make_review(b3, 4, None, datetime(2026, 12, 6, 10, 30))
        r2 = make_review(b2, 4, "Vị trí dễ tìm.", datetime(2026, 12, 7, 12, 15))
        r1 = make_review(b1, 5, "Sân sạch, ánh sáng tốt.", datetime(2026, 12, 8, 13, 30))
        make_review(b4, 1, "Cơ sở khác", datetime(2026, 12, 9))
        return r1, r2, r3

    def test_list_sorted_newest_first(self, client):
        r1, r2, r3 = self._seed_three()
        res = client.get(f"/api/v1/facilities/{FACILITY_A_ID}/reviews")
        assert res.status_code == 200
        body = res.json()
        assert body["message"] == "Lấy danh sách đánh giá thành công."
        assert body["data"] == [
            {"id": r1, "rating": 5, "comment": "Sân sạch, ánh sáng tốt.", "created_at": "2026-12-08T13:30:00Z",
             "reviewer_name": "Khách hàng"},
            {"id": r2, "rating": 4, "comment": "Vị trí dễ tìm.", "created_at": "2026-12-07T12:15:00Z",
             "reviewer_name": "Trần Ngọc Mai"},
            {"id": r3, "rating": 4, "comment": None, "created_at": "2026-12-06T10:30:00Z",
             "reviewer_name": "Chủ sân B"},
        ]
        assert body["meta"] == {"page": 1, "limit": 10, "total": 3, "total_pages": 1}

    def test_same_created_at_sorted_by_id_desc(self, client):
        same = datetime(2026, 12, 8, 9, 0)
        ids = [make_review(make_booking(), 5, None, same) for _ in range(3)]
        res = client.get(f"/api/v1/facilities/{FACILITY_A_ID}/reviews")
        assert [r["id"] for r in res.json()["data"]] == sorted(ids, reverse=True)

    def test_pagination(self, client):
        r1, r2, r3 = self._seed_three()
        res = client.get(f"/api/v1/facilities/{FACILITY_A_ID}/reviews", params={"page": 2, "limit": 2})
        body = res.json()
        assert [r["id"] for r in body["data"]] == [r3]
        assert body["meta"] == {"page": 2, "limit": 2, "total": 3, "total_pages": 2}

    @pytest.mark.parametrize("params", [{"page": 0}, {"limit": 0}, {"limit": 101}])
    def test_pagination_params_invalid(self, client, params):
        res = client.get(f"/api/v1/facilities/{FACILITY_A_ID}/reviews", params=params)
        assert res.status_code == 422
        assert error_code(res) == "VALIDATION_ERROR"

    def test_no_reviews(self, client):
        res = client.get(f"/api/v1/facilities/{FACILITY_B_ID}/reviews")
        assert res.status_code == 200
        assert res.json()["data"] == []
        assert res.json()["meta"] == {"page": 1, "limit": 10, "total": 0, "total_pages": 0}

    def test_public_only_shows_reviewer_name(self, client):
        self._seed_three()
        item = client.get(f"/api/v1/facilities/{FACILITY_A_ID}/reviews").json()["data"][0]
        assert set(item) == {"id", "rating", "comment", "created_at", "reviewer_name"}

    def test_facility_not_found(self, client):
        res = client.get("/api/v1/facilities/999999/reviews")
        assert res.status_code == 404
        assert error_code(res) == "FACILITY_NOT_FOUND"


# ==============================================================================
# 2.1, 2.2 avg_rating, review_count
# ==============================================================================
class TestFacilityRatingStats:
    def test_list_and_detail(self, client):
        TestListFacilityReviews()._seed_three()
        listing = {f["id"]: f for f in client.get("/api/v1/facilities").json()["data"]}
        assert (listing[FACILITY_A_ID]["avg_rating"], listing[FACILITY_A_ID]["review_count"]) == (4.3, 3)
        assert (listing[FACILITY_B_ID]["avg_rating"], listing[FACILITY_B_ID]["review_count"]) == (1.0, 1)

        detail = client.get(f"/api/v1/facilities/{FACILITY_A_ID}").json()["data"]
        assert (detail["avg_rating"], detail["review_count"]) == (4.3, 3)

    def test_no_reviews_returns_null_and_zero(self, client):
        listing = client.get("/api/v1/facilities").json()["data"]
        assert all(f["avg_rating"] is None and f["review_count"] == 0 for f in listing)
        detail = client.get(f"/api/v1/facilities/{FACILITY_B_ID}").json()["data"]
        assert (detail["avg_rating"], detail["review_count"]) == (None, 0)

    def test_round_half_up(self, client):
        for rating in (5, 4, 4, 4):  # trung bình 4.25 thành 4.3
            make_review(make_booking(), rating)
        detail = client.get(f"/api/v1/facilities/{FACILITY_A_ID}").json()["data"]
        assert (detail["avg_rating"], detail["review_count"]) == (4.3, 4)

    def test_list_uses_single_grouped_review_query(self, client):
        """Không N+1: số query đọc reviews không tăng theo số cơ sở trên trang."""
        TestListFacilityReviews()._seed_three()
        statements = []

        def _collect(conn, cursor, statement, params, context, executemany):
            statements.append(statement)

        engine = TestingSessionLocal.kw["bind"]
        event.listen(engine, "before_cursor_execute", _collect)
        try:
            res = client.get("/api/v1/facilities")
        finally:
            event.remove(engine, "before_cursor_execute", _collect)
        assert len(res.json()["data"]) == 2
        review_queries = [s for s in statements if "reviews" in s.lower()]
        assert len(review_queries) == 1
        assert "GROUP BY" in review_queries[0].upper()


# ==============================================================================
# 3.6 GET /bookings/{id} thêm review
# ==============================================================================
class TestBookingDetailReview:
    def test_review_null_when_not_reviewed(self, client):
        bid = make_booking()
        data = client.get(f"/api/v1/bookings/{bid}", headers=auth_header(CUSTOMER_ID)).json()["data"]
        assert data["review"] is None

    def test_review_included(self, client):
        bid = make_booking()
        rid = make_review(bid, 5, "Tốt", datetime(2026, 12, 8, 13, 30))
        data = client.get(f"/api/v1/bookings/{bid}", headers=auth_header(CUSTOMER_ID)).json()["data"]
        assert data["review"] == {"id": rid, "rating": 5, "comment": "Tốt", "created_at": "2026-12-08T13:30:00Z"}
        # Chủ cơ sở cũng thấy đánh giá trên đơn tại cơ sở mình
        owner_view = client.get(f"/api/v1/bookings/{bid}", headers=auth_header(OWNER_A_ID)).json()["data"]
        assert owner_view["review"]["id"] == rid

    def test_created_review_visible_on_booking(self, client):
        bid = make_booking()
        created = post_review(client, bid, {"rating": 2, "comment": "Hơi tối"}).json()["data"]
        data = client.get(f"/api/v1/bookings/{bid}", headers=auth_header(CUSTOMER_ID)).json()["data"]
        assert data["review"] == {k: created[k] for k in ("id", "rating", "comment", "created_at")}
