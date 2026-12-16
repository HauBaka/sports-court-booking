# pyright: reportGeneralTypeIssues=false, reportAttributeAccessIssue=false, reportOptionalMemberAccess=false
from datetime import date, datetime, time, timedelta, timezone
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import BigInteger, create_engine, event
from sqlalchemy.ext.compiler import compiles
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.pool import StaticPool

import app.models  # Đảm bảo tất cả tables đều được nạp vào Base.metadata
from app.api.deps import get_db
from app.core.database import Base
from app.core.security import hash_password
from app.main import app
from app.models.booking import Booking, BookingSlot
from app.models.facility import Court, CourtSlot, Facility, Sport, TimeSlot
from app.models.user import Role, User, UserRole

@compiles(BigInteger, "sqlite")
def _bigint_as_integer(type_, compiler, **kw):
    return "INTEGER"


SQLALCHEMY_DATABASE_URL = "sqlite:///:memory:"

test_engine = create_engine(
    SQLALCHEMY_DATABASE_URL,
    connect_args={"check_same_thread": False},
    poolclass=StaticPool,
)
TestingSessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=test_engine)


def override_get_db():
    db = TestingSessionLocal()
    try:
        yield db
    finally:
        db.close()


FIXED_NOW_VN = datetime(2026, 11, 10, 15, 0, 0, tzinfo=timezone(timedelta(hours=7)))
FIXED_NOW_UTC = datetime(2026, 11, 10, 8, 0, 0, tzinfo=timezone.utc)


@pytest.fixture(autouse=True)
def mock_fixed_clock(monkeypatch):
    """Cố định thời gian hiện tại là 15:00:00 ngày 2026-11-10 (giờ VN)."""
    monkeypatch.setattr("app.api.v1.endpoints.courts.now_vn", lambda: FIXED_NOW_VN)


@pytest.fixture(autouse=True)
def setup_database():
    """Tự động tạo mới database và override get_db trước mỗi test, dọn dẹp sau khi xong."""
    original_override = app.dependency_overrides.get(get_db)
    app.dependency_overrides[get_db] = override_get_db

    Base.metadata.create_all(bind=test_engine)
    db = TestingSessionLocal()

    # Tạo User Owner và Customer
    pwd_hash = hash_password("SecurePass123@")
    owner = User(id=1, name="Chủ Sân Test", email="owner@test.vn", phone="0901111111", password_hash=pwd_hash, is_active=True)
    customer = User(id=2, name="Khách Hàng Test", email="customer@test.vn", phone="0902222222", password_hash=pwd_hash, is_active=True)
    db.add_all([owner, customer])
    db.commit()

    # Sport
    sport = Sport(id=1, name="Cầu lông")
    db.add(sport)
    db.commit()

    # Facility
    facility = Facility(
        id=1,
        owner_id=1,
        name="Cụm Sân Test",
        address="123 Đường Test",
        city="Hồ Chí Minh",
        open_time=time(6, 0),
        close_time=time(23, 0),
        is_active=True,
    )
    db.add(facility)
    db.commit()

    # Court
    court = Court(
        id=101,
        facility_id=1,
        sport_id=1,
        name="Sân Cầu Lông 101",
        open_time=time(6, 0),
        close_time=time(23, 0),
        is_active=True,
    )
    db.add(court)
    db.commit()

    # TimeSlots: slot 6 (08:00-09:00, đã qua so với 15:00)
    # slot 1 (16:00-17:00), slot 2 (17:00-18:00), slot 3 (18:00-19:00), slot 4 (19:00-20:00), slot 5 (20:00-21:00)
    ts_list = [
        TimeSlot(id=6, start_time=time(8, 0), end_time=time(9, 0), duration_minutes=60, label="08:00 - 09:00"),
        TimeSlot(id=1, start_time=time(16, 0), end_time=time(17, 0), duration_minutes=60, label="16:00 - 17:00"),
        TimeSlot(id=2, start_time=time(17, 0), end_time=time(18, 0), duration_minutes=60, label="17:00 - 18:00"),
        TimeSlot(id=3, start_time=time(18, 0), end_time=time(19, 0), duration_minutes=60, label="18:00 - 19:00"),
        TimeSlot(id=4, start_time=time(19, 0), end_time=time(20, 0), duration_minutes=60, label="19:00 - 20:00"),
        TimeSlot(id=5, start_time=time(20, 0), end_time=time(21, 0), duration_minutes=60, label="20:00 - 21:00"),
    ]
    db.add_all(ts_list)
    db.commit()

    # CourtSlots
    cs_list = [
        CourtSlot(id=6, court_id=101, time_slot_id=6, base_price=100000, is_active=True),
        CourtSlot(id=1, court_id=101, time_slot_id=1, base_price=100000, is_active=True),
        CourtSlot(id=2, court_id=101, time_slot_id=2, base_price=100000, is_active=True),
        CourtSlot(id=3, court_id=101, time_slot_id=3, base_price=100000, is_active=True),
        CourtSlot(id=4, court_id=101, time_slot_id=4, base_price=100000, is_active=True),
        CourtSlot(id=5, court_id=101, time_slot_id=5, base_price=100000, is_active=True),
    ]
    db.add_all(cs_list)
    db.commit()

    # Dữ liệu tạo tay cho các trạng thái mục 3.1 trong ngày 2026-11-10:
    target_date = date(2026, 11, 10)
    now_utc = FIXED_NOW_UTC

    # Đơn 1: Đã đặt cọc (DEPOSITED) cho slot 2 (17:00-18:00) -> BOOKED
    booking_deposited = Booking(
        id=201,
        user_id=2,
        court_id=101,
        play_date=target_date,
        start_at=datetime(2026, 11, 10, 10, 0),
        status="DEPOSITED",
        subtotal=100000,
        total_amount=100000,
        deposit_amount=30000,
    )
    db.add(booking_deposited)
    db.commit()
    db.add(
        BookingSlot(
            id=301,
            booking_id=201,
            court_id=101,
            play_date=target_date,
            time_slot_id=2,
            base_price=100000,
            final_price=100000,
            released_at=None,
        )
    )

    # Đơn 2: Đang giữ chỗ (PENDING_DEPOSIT, còn hạn giữ chỗ 10 phút) cho slot 3 (18:00-19:00) -> HOLDING
    booking_holding = Booking(
        id=202,
        user_id=2,
        court_id=101,
        play_date=target_date,
        start_at=datetime(2026, 11, 10, 11, 0),
        status="PENDING_DEPOSIT",
        hold_expires_at=now_utc + timedelta(minutes=8),
        subtotal=100000,
        total_amount=100000,
        deposit_amount=30000,
    )
    db.add(booking_holding)
    db.commit()
    db.add(
        BookingSlot(
            id=302,
            booking_id=202,
            court_id=101,
            play_date=target_date,
            time_slot_id=3,
            base_price=100000,
            final_price=100000,
            released_at=None,
        )
    )

    # Đơn 3: Hết hạn giữ chỗ (PENDING_DEPOSIT, hold_expires_at <= now) cho slot 4 (19:00-20:00) -> AVAILABLE
    booking_expired = Booking(
        id=203,
        user_id=2,
        court_id=101,
        play_date=target_date,
        start_at=datetime(2026, 11, 10, 12, 0),
        status="PENDING_DEPOSIT",
        hold_expires_at=now_utc - timedelta(minutes=5),  # Quá hạn 5 phút trước
        subtotal=100000,
        total_amount=100000,
        deposit_amount=30000,
    )
    db.add(booking_expired)
    db.commit()
    db.add(
        BookingSlot(
            id=303,
            booking_id=203,
            court_id=101,
            play_date=target_date,
            time_slot_id=4,
            base_price=100000,
            final_price=100000,
            released_at=None,
        )
    )

    # Đơn 4: Đã hủy và nhả slot (released_at IS NOT NULL) cho slot 5 (20:00-21:00) -> AVAILABLE
    booking_released = Booking(
        id=204,
        user_id=2,
        court_id=101,
        play_date=target_date,
        start_at=datetime(2026, 11, 10, 13, 0),
        status="CANCELLED",
        subtotal=100000,
        total_amount=100000,
        deposit_amount=30000,
    )
    db.add(booking_released)
    db.commit()
    db.add(
        BookingSlot(
            id=304,
            booking_id=204,
            court_id=101,
            play_date=target_date,
            time_slot_id=5,
            base_price=100000,
            final_price=100000,
            released_at=now_utc - timedelta(hours=1),  # Đã nhả
        )
    )

    db.commit()
    db.close()

    yield

    Base.metadata.drop_all(bind=test_engine)
    if original_override is not None:
        app.dependency_overrides[get_db] = original_override
    else:
        app.dependency_overrides.pop(get_db, None)


@pytest.fixture
def client():
    with TestClient(app, raise_server_exceptions=False) as test_client:
        yield test_client


def test_thieu_date_tra_422(client):
    """Thiếu tham số query date -> 422 Unprocessable Entity."""
    res = client.get("/api/v1/courts/101/slots")
    assert res.status_code == 422
    data = res.json()
    assert data["success"] is False
    assert data["error"]["code"] == "VALIDATION_ERROR"


def test_sai_format_date_tra_422(client):
    """Sai định dạng date (không phải YYYY-MM-DD) -> 422 Unprocessable Entity."""
    res = client.get("/api/v1/courts/101/slots?date=2026-99-99")
    assert res.status_code == 422
    data = res.json()
    assert data["success"] is False
    assert data["error"]["code"] == "VALIDATION_ERROR"

    res_str = client.get("/api/v1/courts/101/slots?date=invalid-date")
    assert res_str.status_code == 422


def test_court_khong_ton_tai_tra_404(client):
    """Sân con không tồn tại -> 404 COURT_NOT_FOUND."""
    res = client.get("/api/v1/courts/99999/slots?date=2026-11-10")
    assert res.status_code == 404
    data = res.json()
    assert data["success"] is False
    assert data["error"]["code"] == "COURT_NOT_FOUND"


def test_ca_ba_trang_thai_va_hold_het_han(client):
    """
    Yêu cầu SCB-141:
    - Trạng thái AVAILABLE, HOLDING, BOOKED theo đúng điều kiện mục 3.1.
    - Đơn hết hạn giữ chỗ hiện là AVAILABLE.
    - Test cho cả 3 trạng thái bằng dữ liệu tạo tay.
    """
    res = client.get("/api/v1/courts/101/slots?date=2026-11-10")
    assert res.status_code == 200
    data = res.json()
    assert data["success"] is True
    assert data["data"]["court_id"] == 101
    assert data["data"]["date"] == "2026-11-10"

    slots = {s["time_slot_id"]: s for s in data["data"]["slots"]}

    # Slot 6: Khung giờ 08:00 - 09:00 đã qua so với mốc 15:00 hôm nay -> UNAVAILABLE
    assert slots[6]["status"] == "UNAVAILABLE"
    assert slots[6]["start_time"] == "08:00:00"
    assert slots[6]["end_time"] == "09:00:00"

    # Slot 1: Không có ai đặt và ở tương lai (16:00 > 15:00) -> AVAILABLE
    assert slots[1]["status"] == "AVAILABLE"
    assert slots[1]["start_time"] == "16:00:00"
    assert slots[1]["end_time"] == "17:00:00"

    # Slot 2: Đơn DEPOSITED (released_at is None) -> BOOKED
    assert slots[2]["status"] == "BOOKED"
    assert slots[2]["start_time"] == "17:00:00"
    assert slots[2]["end_time"] == "18:00:00"

    # Slot 3: Đơn PENDING_DEPOSIT (hold_expires_at > now, released_at is None) -> HOLDING
    assert slots[3]["status"] == "HOLDING"
    assert slots[3]["start_time"] == "18:00:00"
    assert slots[3]["end_time"] == "19:00:00"

    # Slot 4: Đơn PENDING_DEPOSIT nhưng hold_expires_at <= now (hết hạn giữ chỗ 10 phút) -> AVAILABLE
    assert slots[4]["status"] == "AVAILABLE"
    assert slots[4]["start_time"] == "19:00:00"
    assert slots[4]["end_time"] == "20:00:00"

    # Slot 5: Đơn đã nhả (released_at IS NOT NULL) -> AVAILABLE
    assert slots[5]["status"] == "AVAILABLE"
    assert slots[5]["start_time"] == "20:00:00"
    assert slots[5]["end_time"] == "21:00:00"


def test_khung_gio_da_qua_tra_ve_unavailable(client):
    """Khung giờ trong ngày hôm nay nhưng giờ bắt đầu đã qua (hoặc đang diễn ra) -> UNAVAILABLE."""
    res = client.get("/api/v1/courts/101/slots?date=2026-11-10")
    assert res.status_code == 200
    slots = {s["time_slot_id"]: s for s in res.json()["data"]["slots"]}

    # Mốc thời gian mock là 15:00:00 ngày 2026-11-10
    # Khung 08:00 - 09:00 (slot 6) đã qua giờ bắt đầu -> UNAVAILABLE
    assert slots[6]["status"] == "UNAVAILABLE"


@pytest.mark.parametrize(("minute_offset", "first_slot"), [(90, "BOOKED"), (120, "UNAVAILABLE")])
def test_completed_booking_stays_booked_until_each_slot_ends(client, monkeypatch, minute_offset, first_slot):
    play_date = FIXED_NOW_VN.date()
    current_vn = FIXED_NOW_VN + timedelta(minutes=minute_offset)
    monkeypatch.setattr("app.api.v1.endpoints.courts.now_vn", lambda: current_vn)
    with TestingSessionLocal.begin() as db:
        booking = db.get(Booking, 201)
        booking.status = "COMPLETED"
        booking.start_at = datetime.combine(play_date, time(16))
        db.add_all([
            BookingSlot(booking_id=booking.id, court_id=101, play_date=play_date, time_slot_id=1,
                        base_price=100_000, final_price=100_000),
            BookingSlot(booking_id=booking.id, court_id=101, play_date=play_date, time_slot_id=5,
                        base_price=100_000, final_price=100_000, released_at=FIXED_NOW_UTC),
        ])

    res = client.get(f"/api/v1/courts/101/slots?date={play_date}")
    assert res.status_code == 200
    states = {slot["time_slot_id"]: slot["status"] for slot in res.json()["data"]["slots"]}
    assert states[2] == "BOOKED"
    assert states[1] == first_slot
    assert states[5] == "AVAILABLE"


def test_slot_grid_loads_bookings_in_the_booking_slots_query(client):
    booking_queries = []

    def record_booking_queries(conn, cursor, statement, parameters, context, executemany):
        if "FROM booking_slots" in statement or "FROM bookings" in statement:
            booking_queries.append(statement)

    event.listen(test_engine, "before_cursor_execute", record_booking_queries)
    try:
        res = client.get("/api/v1/courts/101/slots?date=2026-11-10")
    finally:
        event.remove(test_engine, "before_cursor_execute", record_booking_queries)

    assert res.status_code == 200
    assert len(booking_queries) == 1, booking_queries


def test_tra_cuu_ngay_qua_khu_tra_ve_unavailable_va_booked(client):
    """
    Tra cứu ngày trong quá khứ (ví dụ hôm qua):
    - Khung không có đặt cọc -> UNAVAILABLE (không khả dụng để đặt).
    - Khung đã đặt cọc trong quá khứ -> BOOKED.
    """
    past_date = date(2026, 11, 9)
    db = TestingSessionLocal()
    booking_past = Booking(
        id=205,
        user_id=2,
        court_id=101,
        play_date=past_date,
        start_at=datetime(2026, 11, 9, 10, 0),
        status="DEPOSITED",
        subtotal=100000,
        total_amount=100000,
        deposit_amount=30000,
    )
    db.add(booking_past)
    db.commit()
    db.add(
        BookingSlot(
            id=305,
            booking_id=205,
            court_id=101,
            play_date=past_date,
            time_slot_id=2,
            base_price=100000,
            final_price=100000,
            released_at=None,
        )
    )
    db.commit()
    db.close()

    res = client.get("/api/v1/courts/101/slots?date=2026-11-09")
    assert res.status_code == 200
    slots = {s["time_slot_id"]: s for s in res.json()["data"]["slots"]}

    # Khung 2 có đơn đặt cọc -> BOOKED
    assert slots[2]["status"] == "BOOKED"
    # Toàn bộ các khung còn lại không có cọc trong ngày quá khứ -> UNAVAILABLE
    assert slots[1]["status"] == "UNAVAILABLE"
    assert slots[3]["status"] == "UNAVAILABLE"
    assert slots[4]["status"] == "UNAVAILABLE"
    assert slots[5]["status"] == "UNAVAILABLE"
    assert slots[6]["status"] == "UNAVAILABLE"
