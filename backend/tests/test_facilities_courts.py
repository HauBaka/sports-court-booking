# Model khai báo bằng Column() kiểu cũ nên Pylance báo sai kiểu khi so sánh/gán thuộc tính; runtime vẫn đúng.
# pyright: reportGeneralTypeIssues=false, reportAttributeAccessIssue=false, reportOptionalMemberAccess=false
import math
from datetime import date, datetime, time, timedelta, timezone
from typing import Generator
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import BigInteger, create_engine
from sqlalchemy.ext.compiler import compiles
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.pool import StaticPool

from app.api.deps import get_db
from app.api.v1.endpoints.facilities import haversine_km
from app.core.database import Base
from app.core.security import create_access_token, hash_password
from app.main import app
from app.models.booking import Booking, BookingSlot
from app.models.facility import Court, CourtSlot, Facility, Service, Sport, TimeSlot
from app.models.user import Role, User, UserRole

# SQLite chỉ autoincrement với INTEGER PRIMARY KEY nên biên dịch BigInteger thành INTEGER
@compiles(BigInteger, "sqlite")
def _bigint_as_integer(type_, compiler, **kw):
    return "INTEGER"


# SQLite in-memory cho test suite
SQLALCHEMY_DATABASE_URL = "sqlite:///:memory:"

test_engine = create_engine(
    SQLALCHEMY_DATABASE_URL,
    connect_args={"check_same_thread": False},
    poolclass=StaticPool,
)
TestingSessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=test_engine)


def override_get_db() -> Generator[Session, None, None]:
    db = TestingSessionLocal()
    try:
        yield db
    finally:
        db.close()


app.dependency_overrides[get_db] = override_get_db


@pytest.fixture(scope="module")
def client():
    with TestClient(app) as test_client:
        yield test_client


@pytest.fixture(scope="module")
def setup_db():
    Base.metadata.create_all(bind=test_engine)
    db = TestingSessionLocal()

    # 1. Roles
    role_customer = Role(id=1, name="CUSTOMER", description="Khách hàng")
    role_owner = Role(id=2, name="OWNER", description="Chủ sân")
    role_admin = Role(id=3, name="ADMIN", description="Quản trị viên")
    db.add_all([role_customer, role_owner, role_admin])
    db.commit()

    # 2. Sports
    sport_badminton = Sport(id=1, name="Cầu lông")
    sport_pickleball = Sport(id=2, name="Pickleball")
    sport_football = Sport(id=3, name="Bóng đá mini")
    db.add_all([sport_badminton, sport_pickleball, sport_football])
    db.commit()

    # 3. Users
    pwd_hash = hash_password("TestPass123@")
    # User 3: Chủ sân A (Owner A)
    owner_a = User(
        id=3,
        name="Trần Văn Chủ A",
        email="owner.a@scb.vn",
        phone="0900000002",
        password_hash=pwd_hash,
        is_active=True,
    )
    # User 4: Khách hàng (Customer)
    customer = User(
        id=4,
        name="Lê Khách Hàng",
        email="customer@scb.vn",
        phone="0900000003",
        password_hash=pwd_hash,
        is_active=True,
    )
    # User 6: Chủ sân B (Owner B)
    owner_b = User(
        id=6,
        name="Nguyễn Văn Chủ B",
        email="owner.b@scb.vn",
        phone="0900000006",
        password_hash=pwd_hash,
        is_active=True,
    )
    db.add_all([owner_a, customer, owner_b])
    db.commit()

    # User Roles
    db.add_all([
        UserRole(user_id=3, role_id=2),
        UserRole(user_id=4, role_id=1),
        UserRole(user_id=6, role_id=2),
    ])
    db.commit()

    # 4. TimeSlots: 06:00 đến 23:00 (17 slots)
    for hour in range(6, 23):
        start_t = time(hour, 0)
        end_t = time(hour + 1, 0)
        ts = TimeSlot(
            id=hour - 5,  # 1 to 17
            start_time=start_t,
            end_time=end_t,
            duration_minutes=60,
            label=f"{hour:02d}:00 - {hour+1:02d}:00",
        )
        db.add(ts)
    db.commit()

    # 5. Facilities
    # Facility 1: Của Owner A, Active, TP.HCM
    fac_1 = Facility(
        id=1,
        owner_id=3,
        name="Cơ Sở Cầu Lông & Pickleball Kỳ Hòa",
        address="238 Ba Tháng Hai, Phường 12, Quận 10",
        city="Hồ Chí Minh",
        district="Quận 10",
        latitude=10.771921,
        longitude=106.671042,
        open_time=time(6, 0),
        close_time=time(23, 0),
        description="Cơ sở Kỳ Hòa hiện đại",
        is_active=True,
    )
    # Facility 2: Của Owner A, Inactive (để test lọc is_active=false không hiện)
    fac_2 = Facility(
        id=2,
        owner_id=3,
        name="Cơ Sở Tạm Dừng Hoạt Động",
        address="100 Đường Ẩn, Quận 3",
        city="Hồ Chí Minh",
        district="Quận 3",
        open_time=time(6, 0),
        close_time=time(22, 0),
        is_active=False,
    )
    # Facility 3: Của Owner B, Active, Hà Nội
    fac_3 = Facility(
        id=3,
        owner_id=6,
        name="Cơ Sở Bóng Đá & Cầu Lông Hà Nội",
        address="456 Kim Mã, Ba Đình",
        city="Hà Nội",
        district="Ba Đình",
        open_time=time(7, 0),
        close_time=time(22, 0),
        is_active=True,
    )
    db.add_all([fac_1, fac_2, fac_3])
    db.commit()

    # 6. Courts & CourtSlots cho Facility 1
    # Sân 1: Cầu lông, 06:00 - 23:00, 100.000 VNĐ
    court_1 = Court(
        id=1,
        facility_id=1,
        sport_id=1,
        name="Sân Cầu Lông 1 (Thảm Yonex)",
        court_type="STANDARD",
        environment="INDOOR",
        open_time=time(6, 0),
        close_time=time(23, 0),
        is_active=True,
    )
    # Sân 2: Cầu lông, 06:00 - 23:00, 100.000 VNĐ
    court_2 = Court(
        id=2,
        facility_id=1,
        sport_id=1,
        name="Sân Cầu Lông 2 (Thảm Yonex)",
        court_type="STANDARD",
        environment="INDOOR",
        open_time=time(6, 0),
        close_time=time(23, 0),
        is_active=True,
    )
    # Sân 3: Pickleball, 07:00 - 22:00, 120.000 VNĐ
    court_3 = Court(
        id=3,
        facility_id=1,
        sport_id=2,
        name="Sân Pickleball 1",
        court_type="STANDARD",
        environment="INDOOR",
        open_time=time(7, 0),
        close_time=time(22, 0),
        is_active=True,
    )
    # Sân 4: Tạm dừng hoạt động (is_active=False)
    court_4 = Court(
        id=4,
        facility_id=1,
        sport_id=1,
        name="Sân Đang Sửa Chữa",
        court_type="STANDARD",
        environment="INDOOR",
        open_time=time(6, 0),
        close_time=time(23, 0),
        is_active=False,
    )
    db.add_all([court_1, court_2, court_3, court_4])
    db.commit()

    # Gán slots cho court 1, 2 (id 1..17: giá 100.000)
    for slot_id in range(1, 18):
        db.add(CourtSlot(court_id=1, time_slot_id=slot_id, base_price=100000, is_active=True))
        db.add(CourtSlot(court_id=2, time_slot_id=slot_id, base_price=100000, is_active=True))
    # Gán slots cho court 3 (id 2..16: giá 120.000)
    for slot_id in range(2, 17):
        db.add(CourtSlot(court_id=3, time_slot_id=slot_id, base_price=120000, is_active=True))
    db.commit()

    # Sân của Facility 3: Bóng đá mini (sport_id=3)
    court_fac3 = Court(
        id=10,
        facility_id=3,
        sport_id=3,
        name="Sân Bóng Đá Mini 1",
        court_type="STANDARD",
        environment="OUTDOOR",
        open_time=time(7, 0),
        close_time=time(22, 0),
        is_active=True,
    )
    # Sân thuộc Facility 2 (cơ sở đã ngưng hoạt động)
    court_in_inactive_fac = Court(
        id=20,
        facility_id=2,
        sport_id=1,
        name="Sân Của Cơ Sở Đã Tắt",
        court_type="STANDARD",
        environment="INDOOR",
        open_time=time(6, 0),
        close_time=time(22, 0),
        is_active=True,
    )
    db.add_all([court_fac3, court_in_inactive_fac])
    db.commit()
    for slot_id in range(2, 17):
        db.add(CourtSlot(court_id=10, time_slot_id=slot_id, base_price=200000, is_active=True))
    db.commit()

    # 7. Services: cơ sở 1 có 2 dịch vụ đang bán + 1 dịch vụ đã tắt; cơ sở 3 (Owner B) có 1 dịch vụ
    db.add_all([
        Service(id=1, facility_id=1, name="Thuê vợt", unit_price=20000, unit="bộ/giờ", is_active=True),
        Service(id=2, facility_id=1, name="Nước khoáng", unit_price=10000, unit="chai", is_active=True),
        Service(id=3, facility_id=1, name="Dịch vụ đã tắt", unit_price=5000, unit="cái", is_active=False),
        Service(id=4, facility_id=3, name="Bóng thi đấu", unit_price=50000, unit="quả", is_active=True),
    ])
    db.commit()

    db.close()
    yield
    Base.metadata.drop_all(bind=test_engine)


def get_token(user_id: int) -> dict:
    token = create_access_token(data={"sub": str(user_id)})
    return {"Authorization": f"Bearer {token}"}


# ==============================================================================
# SUBTASK 1 TESTS: CƠ SỞ THỂ THAO (2.1, 2.2, 2.3)
# ==============================================================================
class TestSubtask1Facilities:
    def test_2_1_list_facilities_public_pagination(self, client, setup_db):
        """2.1 Danh sách cơ sở có phân trang, trả min_price, max_price, total_courts."""
        res = client.get("/api/v1/facilities?page=1&limit=10")
        assert res.status_code == 200
        data = res.json()
        assert data["success"] is True
        assert "message" in data
        assert "meta" in data
        assert data["meta"]["page"] == 1
        assert data["meta"]["limit"] == 10
        assert data["meta"]["total"] == 2  # Cơ sở 1 và 3 (cơ sở 2 is_active=False bị loại)

        fac1 = next(f for f in data["data"] if f["id"] == 1)
        assert fac1["name"] == "Cơ Sở Cầu Lông & Pickleball Kỳ Hòa"
        assert fac1["min_price"] == 100000
        assert fac1["max_price"] == 120000
        assert fac1["total_courts"] == 3  # Sân 1, 2, 3 active (sân 4 inactive bị loại)

    def test_2_1_list_uses_constant_number_of_queries(self, client, setup_db):
        """Số query không tăng theo số cơ sở trong trang (không N+1)."""
        from sqlalchemy import event

        statements = []

        def count(conn, cursor, statement, *args):
            statements.append(statement)

        event.listen(test_engine, "before_cursor_execute", count)
        try:
            res = client.get("/api/v1/facilities?limit=50")
        finally:
            event.remove(test_engine, "before_cursor_execute", count)
        assert res.status_code == 200
        assert len(res.json()["data"]) >= 2
        assert len(statements) <= 6

    def test_2_1_inactive_facilities_hidden(self, client, setup_db):
        """YÊU CẦU: Cơ sở is_active = false không hiện trong danh sách công khai."""
        res = client.get("/api/v1/facilities")
        data = res.json()
        facility_ids = [f["id"] for f in data["data"]]
        assert 2 not in facility_ids  # Facility 2 is_active=False

    def test_2_1_filter_by_sport_id(self, client, setup_db):
        """2.1 Lọc theo sport_id."""
        # sport_id = 3 (Bóng đá): chỉ có facility 3
        res = client.get("/api/v1/facilities?sport_id=3")
        assert res.status_code == 200
        data = res.json()["data"]
        assert len(data) == 1
        assert data[0]["id"] == 3

        # sport_id = 2 (Pickleball): chỉ có facility 1
        res = client.get("/api/v1/facilities?sport_id=2")
        assert res.status_code == 200
        data = res.json()["data"]
        assert len(data) == 1
        assert data[0]["id"] == 1

    def test_2_1_filter_by_city(self, client, setup_db):
        """2.1 Lọc theo tỉnh/thành phố."""
        res = client.get("/api/v1/facilities?city=Hà Nội")
        assert res.status_code == 200
        data = res.json()["data"]
        assert len(data) == 1
        assert data[0]["id"] == 3

    def test_2_1_filter_by_search(self, client, setup_db):
        """2.1 Tìm kiếm theo tên hoặc địa chỉ."""
        res = client.get("/api/v1/facilities?search=Kỳ Hòa")
        assert res.status_code == 200
        data = res.json()["data"]
        assert len(data) == 1
        assert data[0]["id"] == 1

        res = client.get("/api/v1/facilities?search=Ba Tháng Hai")
        assert res.status_code == 200
        assert len(res.json()["data"]) == 1

    def test_2_2_get_facility_detail(self, client, setup_db):
        """2.2 Xem chi tiết cơ sở và danh sách sân con trực thuộc."""
        res = client.get("/api/v1/facilities/1")
        assert res.status_code == 200
        data = res.json()["data"]
        assert data["id"] == 1
        assert data["name"] == "Cơ Sở Cầu Lông & Pickleball Kỳ Hòa"
        assert len(data["courts"]) == 3  # Chỉ các sân is_active = true
        court_ids = [c["id"] for c in data["courts"]]
        assert 1 in court_ids
        assert 2 in court_ids
        assert 3 in court_ids
        assert 4 not in court_ids

    def test_2_2_get_facility_detail_not_found(self, client, setup_db):
        """2.2 Cơ sở không tồn tại hoặc inactive trả về 404."""
        res = client.get("/api/v1/facilities/9999")
        assert res.status_code == 404
        assert res.json()["error"]["code"] == "FACILITY_NOT_FOUND"

        # Facility 2 is_active=False
        res_inactive = client.get("/api/v1/facilities/2")
        assert res_inactive.status_code == 404
        assert res_inactive.json()["error"]["code"] == "FACILITY_NOT_FOUND"

    def test_2_3_create_facility_success(self, client, setup_db):
        """2.3 Tạo cơ sở mới: Tự động gán owner_id là người dùng hiện tại."""
        body = {
            "name": "Cơ Sở Cầu Lông Tân Bình Mới",
            "address": "123 Hoàng Hoa Thám, Phường 13, Tân Bình",
            "city": "Hồ Chí Minh",
            "district": "Quận Tân Bình",
            "latitude": 10.7992,
            "longitude": 106.6501,
            "open_time": "06:00:00",
            "close_time": "23:00:00",
            "description": "Cơ sở cầu lông mới",
        }
        headers = get_token(user_id=3)  # Owner A
        res = client.post("/api/v1/facilities", json=body, headers=headers)
        assert res.status_code == 201
        data = res.json()["data"]
        assert data["name"] == body["name"]
        assert data["owner_id"] == 3  # Tự gán đúng owner hiện tại
        assert data["is_active"] is True

    def test_2_3_create_facility_forbidden_for_customer(self, client, setup_db):
        """2.3 Khách hàng gọi API tạo cơ sở bị từ chối 403 AUTH_FORBIDDEN."""
        body = {
            "name": "Cơ Sở Của Khách",
            "address": "123 Đường Không Quyền",
            "city": "Hồ Chí Minh",
            "open_time": "06:00:00",
            "close_time": "23:00:00",
        }
        headers = get_token(user_id=4)  # Customer
        res = client.post("/api/v1/facilities", json=body, headers=headers)
        assert res.status_code == 403
        assert res.json()["error"]["code"] == "AUTH_FORBIDDEN"

    def test_2_3_create_facility_invalid_times(self, client, setup_db):
        """2.3 Giờ mở cửa >= giờ đóng cửa bị từ chối 422."""
        body = {
            "name": "Cơ Sở Lỗi Giờ",
            "address": "123 Đường Sai Giờ",
            "city": "Hồ Chí Minh",
            "open_time": "23:00:00",
            "close_time": "06:00:00",
        }
        headers = get_token(user_id=3)
        res = client.post("/api/v1/facilities", json=body, headers=headers)
        assert res.status_code == 422
        assert res.json()["error"]["code"] == "VALIDATION_ERROR"


# ==============================================================================
# 2.1 LỌC THEO KHOẢNG CÁCH (lat, lng, radius_km)
# ==============================================================================
# Gốc tìm kiếm đặt ở Đà Nẵng, cách xa mọi cơ sở của setup_db nên chỉ các cơ sở tạm bên dưới nằm trong bán kính nhỏ.
GEO_LAT, GEO_LNG = 16.0, 108.0
KM_PER_DEG_LNG = 111.0 * math.cos(math.radians(GEO_LAT))
GEO_IDS = {"near_a": 101, "near_b": 102, "east": 103, "corner": 104, "far": 105, "no_coords": 106, "inactive": 107}


@pytest.fixture
def geo_facilities(setup_db):
    def make(fid, lat, lng, is_active=True):
        return Facility(
            id=fid, owner_id=3, name=f"Geo {fid}", address=f"{fid} Đường Thử", city="Đà Nẵng",
            latitude=lat, longitude=lng, open_time=time(6, 0), close_time=time(22, 0), is_active=is_active,
        )

    db = TestingSessionLocal()
    db.add_all([
        make(GEO_IDS["near_a"], GEO_LAT + 0.01, GEO_LNG),            # ~1,1 km phía bắc
        make(GEO_IDS["near_b"], GEO_LAT + 0.03, GEO_LNG),            # ~3,3 km phía bắc
        # ~4,9 km phía đông: nếu khung chữ nhật chia kinh độ cho 111 thay vì 111*cos(lat) thì bị cắt nhầm
        make(GEO_IDS["east"], GEO_LAT, GEO_LNG + 4.9 / KM_PER_DEG_LNG),
        # Góc khung chữ nhật bán kính 5 km: nằm trong khung nhưng cách ~6,4 km nên phải bị Haversine loại
        make(GEO_IDS["corner"], GEO_LAT + 0.9 * 5 / 111.0, GEO_LNG + 0.9 * 5 / KM_PER_DEG_LNG),
        make(GEO_IDS["far"], GEO_LAT + 0.10, GEO_LNG),               # ~11,1 km
        make(GEO_IDS["no_coords"], None, None),                      # chưa có tọa độ
        make(GEO_IDS["inactive"], GEO_LAT + 0.005, GEO_LNG, is_active=False),  # gần nhất nhưng đã ngưng hoạt động
    ])
    db.commit()
    db.close()
    yield
    db = TestingSessionLocal()
    db.query(Facility).filter(Facility.id.in_(GEO_IDS.values())).delete(synchronize_session=False)
    db.commit()
    db.close()


def nearby(client, **params):
    params = {"lat": GEO_LAT, "lng": GEO_LNG, **params}
    return client.get("/api/v1/facilities", params=params)


class TestFacilityNearby:
    def test_haversine_known_distance(self):
        """Hà Nội (21.0285, 105.8542) đến TP.HCM (10.8231, 106.6297) khoảng 1.138 km."""
        assert haversine_km(21.0285, 105.8542, 10.8231, 106.6297) == pytest.approx(1138, abs=5)
        assert haversine_km(10.0, 106.0, 10.0, 106.0) == 0

    def test_distance_sorted_ascending_and_outside_radius_removed(self, client, geo_facilities):
        res = nearby(client, radius_km=5)
        assert res.status_code == 200
        data = res.json()["data"]
        assert [f["id"] for f in data] == [GEO_IDS["near_a"], GEO_IDS["near_b"], GEO_IDS["east"]]
        distances = [f["distance_km"] for f in data]
        assert distances == sorted(distances)
        assert distances[0] == pytest.approx(1.11, abs=0.01)
        assert distances[1] == pytest.approx(3.34, abs=0.01)
        assert distances[2] == pytest.approx(4.91, abs=0.02)
        assert res.json()["meta"]["total"] == 3

    def test_corner_of_bounding_box_removed_by_haversine(self, client, geo_facilities):
        """Cơ sở ở góc khung chữ nhật (trong khung nhưng ngoài hình tròn) không được trả về."""
        corner_distance = haversine_km(GEO_LAT, GEO_LNG, GEO_LAT + 0.9 * 5 / 111.0, GEO_LNG + 0.9 * 5 / KM_PER_DEG_LNG)
        assert corner_distance > 5
        ids = [f["id"] for f in nearby(client, radius_km=5).json()["data"]]
        assert GEO_IDS["corner"] not in ids
        # Bán kính đủ lớn thì góc đó vào danh sách
        ids = [f["id"] for f in nearby(client, radius_km=7).json()["data"]]
        assert GEO_IDS["corner"] in ids

    def test_radius_boundary_is_inclusive(self, client, geo_facilities):
        """Cơ sở cách đúng radius_km vẫn được trả về, chỉ cần bán kính nhỏ hơn một chút là bị loại."""
        exact = haversine_km(GEO_LAT, GEO_LNG, GEO_LAT + 0.03, GEO_LNG)
        ids = [f["id"] for f in nearby(client, radius_km=exact).json()["data"]]
        assert GEO_IDS["near_b"] in ids
        ids = [f["id"] for f in nearby(client, radius_km=exact - 1e-6).json()["data"]]
        assert GEO_IDS["near_b"] not in ids
        assert GEO_IDS["near_a"] in ids

    def test_facility_without_coordinates_is_excluded(self, client, geo_facilities):
        """Cơ sở thiếu tọa độ không xuất hiện khi lọc theo vị trí, dù bán kính phủ cả nước."""
        res = nearby(client, radius_km=5000)
        assert res.status_code == 200
        ids = [f["id"] for f in res.json()["data"]]
        assert GEO_IDS["no_coords"] not in ids
        assert 3 not in ids  # Cơ sở Hà Nội của seed cũng chưa có tọa độ
        assert 1 in ids  # Cơ sở TP.HCM có tọa độ nên vẫn nằm trong bán kính 5.000 km
        # Không lọc theo vị trí thì cơ sở thiếu tọa độ vẫn hiện như cũ
        all_ids = [f["id"] for f in client.get("/api/v1/facilities?limit=100").json()["data"]]
        assert GEO_IDS["no_coords"] in all_ids and 3 in all_ids

    def test_inactive_facility_is_excluded(self, client, geo_facilities):
        ids = [f["id"] for f in nearby(client, radius_km=5).json()["data"]]
        assert GEO_IDS["inactive"] not in ids

    def test_far_facility_included_with_larger_radius(self, client, geo_facilities):
        data = nearby(client, radius_km=12).json()["data"]
        assert data[-1]["id"] == GEO_IDS["far"]
        assert data[-1]["distance_km"] == pytest.approx(11.12, abs=0.02)

    def test_pagination_after_distance_sort(self, client, geo_facilities):
        res = nearby(client, radius_km=5, limit=2, page=2)
        body = res.json()
        assert [f["id"] for f in body["data"]] == [GEO_IDS["east"]]
        assert body["meta"] == {"page": 2, "limit": 2, "total": 3, "total_pages": 2}

    def test_combined_with_city_filter(self, client, geo_facilities):
        ids = [f["id"] for f in nearby(client, radius_km=5, city="Đà Nẵng").json()["data"]]
        assert ids == [GEO_IDS["near_a"], GEO_IDS["near_b"], GEO_IDS["east"]]
        assert nearby(client, radius_km=5, city="Hà Nội").json()["data"] == []

    def test_max_radius_is_accepted(self, client, geo_facilities):
        """radius_km đúng bằng giới hạn trên 20040 vẫn hợp lệ và trả cơ sở có tọa độ."""
        res = nearby(client, radius_km=20040)
        assert res.status_code == 200
        ids = [f["id"] for f in res.json()["data"]]
        assert GEO_IDS["near_a"] in ids and GEO_IDS["no_coords"] not in ids

    def test_no_facility_in_radius_returns_empty_list(self, client, geo_facilities):
        res = client.get("/api/v1/facilities", params={"lat": 0, "lng": 0, "radius_km": 1})
        assert res.status_code == 200
        assert res.json()["data"] == []
        assert res.json()["meta"]["total"] == 0
        assert res.json()["meta"]["total_pages"] == 0

    def test_distance_km_is_null_without_location(self, client, geo_facilities):
        data = client.get("/api/v1/facilities?limit=100").json()["data"]
        assert data and all(f["distance_km"] is None for f in data)

    @pytest.mark.parametrize(
        "params, missing",
        [
            ({"lat": 16.0}, {"lng", "radius_km"}),
            ({"lng": 108.0}, {"lat", "radius_km"}),
            ({"radius_km": 5}, {"lat", "lng"}),
            ({"lat": 16.0, "lng": 108.0}, {"radius_km"}),
            ({"lat": 16.0, "radius_km": 5}, {"lng"}),
        ],
    )
    def test_partial_location_params_rejected(self, client, setup_db, params, missing):
        res = client.get("/api/v1/facilities", params=params)
        assert res.status_code == 422
        error = res.json()["error"]
        assert error["code"] == "VALIDATION_ERROR"
        assert {d["field"] for d in error["details"]} == missing

    @pytest.mark.parametrize(
        "params, field",
        [
            ({"lat": 91, "lng": 108, "radius_km": 5}, "lat"),
            ({"lat": -91, "lng": 108, "radius_km": 5}, "lat"),
            ({"lat": 16, "lng": 181, "radius_km": 5}, "lng"),
            ({"lat": 16, "lng": 108, "radius_km": 0}, "radius_km"),
            ({"lat": 16, "lng": 108, "radius_km": -3}, "radius_km"),
            ({"lat": 16, "lng": 108, "radius_km": "inf"}, "radius_km"),  # inf qua được gt=0 nên phải có giới hạn trên
            ({"lat": 16, "lng": 108, "radius_km": "-inf"}, "radius_km"),
            ({"lat": 16, "lng": 108, "radius_km": "nan"}, "radius_km"),
            ({"lat": 16, "lng": 108, "radius_km": 20041}, "radius_km"),
            ({"lat": "inf", "lng": 108, "radius_km": 5}, "lat"),
            ({"lat": "abc", "lng": 108, "radius_km": 5}, "lat"),
        ],
    )
    def test_invalid_location_values_rejected(self, client, setup_db, params, field):
        res = client.get("/api/v1/facilities", params=params)
        assert res.status_code == 422
        error = res.json()["error"]
        assert error["code"] == "VALIDATION_ERROR"
        assert field in {d["field"] for d in error["details"]}

    def test_nearby_uses_constant_number_of_queries(self, client, geo_facilities):
        from sqlalchemy import event

        statements = []

        def count(conn, cursor, statement, *args):
            statements.append(statement)

        event.listen(test_engine, "before_cursor_execute", count)
        try:
            res = nearby(client, radius_km=12, limit=50)
        finally:
            event.remove(test_engine, "before_cursor_execute", count)
        assert res.status_code == 200
        assert len(res.json()["data"]) == 5  # near_a, near_b, east, corner, far
        assert len(statements) <= 6


# ==============================================================================
# SUBTASK 2 TESTS: SÂN CON & KHỞI TẠO COURT_SLOTS (2.4, 2.5, 2.6)
# ==============================================================================
class TestSubtask2Courts:
    def test_2_4_list_courts_of_facility(self, client, setup_db):
        """2.4 Lấy danh sách sân con của cơ sở."""
        res = client.get("/api/v1/facilities/1/courts")
        assert res.status_code == 200
        data = res.json()["data"]
        assert len(data) == 3
        assert all(c["facility_id"] == 1 for c in data)

    def test_2_4_list_courts_non_existent_facility(self, client, setup_db):
        """2.4 Cơ sở không tồn tại trả về 404."""
        res = client.get("/api/v1/facilities/9999/courts")
        assert res.status_code == 404
        assert res.json()["error"]["code"] == "FACILITY_NOT_FOUND"

    def test_2_4_list_courts_of_inactive_facility_hidden(self, client, setup_db):
        """Cơ sở is_active=false thì danh sách sân con cũng không công khai."""
        res = client.get("/api/v1/facilities/2/courts")
        assert res.status_code == 404
        assert res.json()["error"]["code"] == "FACILITY_NOT_FOUND"

    def test_2_6_court_of_inactive_facility_hidden(self, client, setup_db):
        """Sân thuộc cơ sở đã ngưng hoạt động trả 404 COURT_NOT_FOUND."""
        res = client.get("/api/v1/courts/20")
        assert res.status_code == 404
        assert res.json()["error"]["code"] == "COURT_NOT_FOUND"

    def test_2_6_inactive_court_hidden(self, client, setup_db):
        """Sân is_active=false trả 404 COURT_NOT_FOUND trên endpoint công khai."""
        res = client.get("/api/v1/courts/4")  # Sân đang sửa chữa
        assert res.status_code == 404
        assert res.json()["error"]["code"] == "COURT_NOT_FOUND"

    def test_2_6_get_court_detail(self, client, setup_db):
        """2.6 Lấy chi tiết sân con."""
        res = client.get("/api/v1/courts/1")
        assert res.status_code == 200
        data = res.json()["data"]
        assert data["id"] == 1
        assert data["name"] == "Sân Cầu Lông 1 (Thảm Yonex)"
        assert data["open_time"] == "06:00:00"
        assert data["close_time"] == "23:00:00"

    def test_2_6_get_court_detail_not_found(self, client, setup_db):
        """2.6 Sân không tồn tại trả về 404."""
        res = client.get("/api/v1/courts/9999")
        assert res.status_code == 404
        assert res.json()["error"]["code"] == "COURT_NOT_FOUND"

    def test_2_5_create_court_with_slots_in_transaction(self, client, setup_db):
        """
        YÊU CẦU: Tạo sân với default_base_price = 100000, giờ 06:00–23:00
        thì mỗi khung giờ nằm trong khoảng có đúng một court_slots giá 100.000 trong cùng transaction.
        """
        body = {
            "name": "Sân Cầu Lông 99 Mới",
            "sport_id": 1,
            "court_type": "STANDARD",
            "environment": "INDOOR",
            "open_time": "06:00:00",
            "close_time": "23:00:00",
            "default_base_price": 100000,
        }
        headers = get_token(user_id=3)  # Owner A sở hữu Facility 1
        res = client.post("/api/v1/facilities/1/courts", json=body, headers=headers)
        assert res.status_code == 201
        court_data = res.json()["data"]
        court_id = court_data["id"]

        # Kiểm tra court_slots đã được tạo trong cùng transaction
        db = TestingSessionLocal()
        slots = db.query(CourtSlot).filter(CourtSlot.court_id == court_id).all()
        assert len(slots) == 17  # Đúng 17 khung giờ từ 06:00 đến 23:00
        for slot in slots:
            assert slot.base_price == 100000
            assert slot.is_active is True
        db.close()

    def test_2_5_create_court_open_time_ge_close_time_rejected(self, client, setup_db):
        """YÊU CẦU: open_time >= close_time bị từ chối (422)."""
        body = {
            "name": "Sân Lỗi Giờ",
            "sport_id": 1,
            "open_time": "18:00:00",
            "close_time": "18:00:00",
            "default_base_price": 100000,
        }
        headers = get_token(user_id=3)
        res = client.post("/api/v1/facilities/1/courts", json=body, headers=headers)
        assert res.status_code == 422
        assert res.json()["error"]["code"] == "VALIDATION_ERROR"

    def test_2_5_create_court_outside_facility_hours_rejected(self, client, setup_db):
        """Giờ sân con nằm ngoài giờ cơ sở bị từ chối 422."""
        # Facility 1 mở 06:00 đến 23:00. Thử tạo sân mở từ 05:00
        body = {
            "name": "Sân Vượt Giờ Cơ Sở",
            "sport_id": 1,
            "open_time": "05:00:00",
            "close_time": "22:00:00",
            "default_base_price": 100000,
        }
        headers = get_token(user_id=3)
        res = client.post("/api/v1/facilities/1/courts", json=body, headers=headers)
        assert res.status_code == 422
        assert res.json()["error"]["code"] == "VALIDATION_ERROR"

    def test_2_5_create_court_other_owner_forbidden(self, client, setup_db):
        """Chủ sân khác (Owner B) tạo sân ở cơ sở của Owner A bị từ chối 403."""
        body = {
            "name": "Sân Trộm",
            "sport_id": 1,
            "open_time": "06:00:00",
            "close_time": "23:00:00",
            "default_base_price": 100000,
        }
        headers = get_token(user_id=6)  # Owner B
        res = client.post("/api/v1/facilities/1/courts", json=body, headers=headers)
        assert res.status_code == 403
        assert res.json()["error"]["code"] == "AUTH_FORBIDDEN"

    def test_2_5_create_court_unknown_sport_rejected(self, client, setup_db):
        """sport_id không tồn tại trả 422 thay vì 500 do lỗi khóa ngoại."""
        body = {
            "name": "Sân Môn Lạ",
            "sport_id": 9999,
            "open_time": "06:00:00",
            "close_time": "23:00:00",
            "default_base_price": 100000,
        }
        res = client.post("/api/v1/facilities/1/courts", json=body, headers=get_token(user_id=3))
        assert res.status_code == 422
        assert res.json()["error"]["code"] == "VALIDATION_ERROR"

    def test_2_5_create_court_without_matching_slots_rejected(self, client, setup_db):
        """Giờ lẻ không chứa trọn khung giờ nào thì trả 400 TIME_SLOT_INVALID và không tạo sân."""
        db = TestingSessionLocal()
        before = db.query(Court).count()
        db.close()
        body = {
            "name": "Sân Giờ Lẻ",
            "sport_id": 1,
            "open_time": "06:30:00",
            "close_time": "07:20:00",
            "default_base_price": 100000,
        }
        res = client.post("/api/v1/facilities/1/courts", json=body, headers=get_token(user_id=3))
        assert res.status_code == 400
        assert res.json()["error"]["code"] == "TIME_SLOT_INVALID"
        db = TestingSessionLocal()
        assert db.query(Court).count() == before
        db.close()

    def test_2_5_rollback_on_error_no_orphan_court(self, client, setup_db, monkeypatch):
        """
        YÊU CẦU: Lỗi giữa chừng thì không còn bản ghi courts mồ côi (Rollback).
        """
        db_before = TestingSessionLocal()
        count_courts_before = db_before.query(Court).count()
        db_before.close()

        # Giả lập lỗi giữa chừng khi thêm CourtSlot
        original_query = Session.query

        def faulty_query(self, *args, **kwargs):
            if args and args[0] is TimeSlot:
                raise RuntimeError("Mô phỏng lỗi DB giữa transaction khi lấy time_slots!")
            return original_query(self, *args, **kwargs)

        monkeypatch.setattr(Session, "query", faulty_query)

        body = {
            "name": "Sân Mồ Côi Cần Rollback",
            "sport_id": 1,
            "open_time": "06:00:00",
            "close_time": "23:00:00",
            "default_base_price": 100000,
        }
        headers = get_token(user_id=3)

        with pytest.raises(RuntimeError):
            client.post("/api/v1/facilities/1/courts", json=body, headers=headers)

        # Kiểm tra sau khi rollback: Số lượng sân không tăng, không có bản ghi mồ côi
        db_after = TestingSessionLocal()
        count_courts_after = db_after.query(Court).count()
        orphan = db_after.query(Court).filter(Court.name == "Sân Mồ Côi Cần Rollback").first()
        db_after.close()

        assert count_courts_after == count_courts_before
        assert orphan is None


# ==============================================================================
# SUBTASK 3 TESTS: CẬP NHẬT SÂN CON, KIỂM XUNG ĐỘT, TẠM NGƯNG (2.7)
# ==============================================================================
class TestSubtask3CourtUpdate:
    def test_2_7_other_owner_update_forbidden(self, client, setup_db):
        """SAN-06: Chủ khác không sửa được sân con -> 403 AUTH_FORBIDDEN."""
        headers = get_token(user_id=6)  # Owner B
        res = client.patch("/api/v1/courts/1", json={"name": "Sân bị sửa trái phép"}, headers=headers)
        assert res.status_code == 403
        assert res.json()["error"]["code"] == "AUTH_FORBIDDEN"

        # Tên không bị đổi
        db = TestingSessionLocal()
        court = db.query(Court).filter(Court.id == 1).first()
        assert court.name == "Sân Cầu Lông 1 (Thảm Yonex)"
        db.close()

    def test_2_7_change_schedule_rejected_if_deposited_booking_in_cutoff_slot(self, client, setup_db):
        """
        SAN-07: Đổi giờ đóng cửa 23:00 -> 22:00 khi có đơn DEPOSITED ở slot 17 (22:00-23:00)
        Bị từ chối bằng 400 CANNOT_UPDATE_COURT_SCHEDULE_ACTIVE_BOOKINGS.
        """
        db = TestingSessionLocal()
        play_date = date.today() + timedelta(days=2)
        start_at = datetime.combine(play_date, time(22, 0))

        # Tạo đơn đặt DEPOSITED ở slot 17 (22:00 - 23:00)
        booking = Booking(
            user_id=4,
            court_id=1,
            play_date=play_date,
            start_at=start_at,
            status="DEPOSITED",
            subtotal=100000,
            service_total=0,
            total_amount=100000,
            deposit_amount=30000,
            deposit_percent=30,
        )
        db.add(booking)
        db.flush()

        slot_item = BookingSlot(
            booking_id=booking.id,
            court_id=1,
            play_date=play_date,
            time_slot_id=17,  # Slot 22:00-23:00
            base_price=100000,
            final_price=100000,
            multiplier=1.00,
            released_at=None,
        )
        db.add(slot_item)
        db.commit()
        booking_id = booking.id
        db.close()

        # Gọi PATCH đổi giờ đóng cửa về 22:00:00 (cắt bỏ slot 17)
        headers = get_token(user_id=3)
        res = client.patch("/api/v1/courts/1", json={"close_time": "22:00:00"}, headers=headers)
        assert res.status_code == 400
        assert res.json()["error"]["code"] == "CANNOT_UPDATE_COURT_SCHEDULE_ACTIVE_BOOKINGS"

        # Dọn dẹp đơn test
        db_clean = TestingSessionLocal()
        b_clean = db_clean.query(Booking).filter(Booking.id == booking_id).first()
        b_clean.status = "CANCELLED"
        b_clean.cancelled_at = datetime.now(timezone.utc)
        for s in b_clean.slots:
            s.released_at = datetime.now(timezone.utc)
        db_clean.commit()
        db_clean.close()

    def test_2_7_change_schedule_sync_court_slots_success(self, client, setup_db):
        """
        SAN-08: Đổi giờ đóng cửa 23:00 thành 22:00 khi không có lịch xung đột.
        Khung giờ sau 22:00 (slot 17) có is_active = false, các khung khác vẫn true.
        """
        headers = get_token(user_id=3)  # Owner A
        res = client.patch("/api/v1/courts/2", json={"close_time": "22:00:00"}, headers=headers)
        assert res.status_code == 200
        data = res.json()["data"]
        assert data["close_time"] == "22:00:00"

        # Kiểm tra bảng court_slots của sân 2
        db = TestingSessionLocal()
        inactive_slots = (
            db.query(CourtSlot.time_slot_id)
            .filter(CourtSlot.court_id == 2, CourtSlot.is_active == False)
            .all()
        )
        inactive_ids = [s[0] for s in inactive_slots]
        assert inactive_ids == [17]  # Đúng khung 17 (22:00-23:00) chuyển thành false

        active_count = (
            db.query(CourtSlot)
            .filter(CourtSlot.court_id == 2, CourtSlot.is_active == True)
            .count()
        )
        assert active_count == 16  # 16 khung từ 06:00 đến 22:00 vẫn active
        db.close()

    def test_2_7_deactivate_court_rejected_if_deposited_booking(self, client, setup_db):
        """
        YÊU CẦU: Tạm ngưng sân: từ chối bằng 400 CANNOT_DEACTIVATE_COURT_ACTIVE_BOOKINGS
        nếu có lịch DEPOSITED trong tương lai.
        """
        db = TestingSessionLocal()
        play_date = date.today() + timedelta(days=3)
        booking = Booking(
            user_id=4,
            court_id=1,
            play_date=play_date,
            start_at=datetime.combine(play_date, time(10, 0)),
            status="DEPOSITED",
            total_amount=100000,
            deposit_amount=30000,
            deposit_percent=30,
        )
        db.add(booking)
        db.commit()
        booking_id = booking.id
        db.close()

        headers = get_token(user_id=3)
        res = client.patch("/api/v1/courts/1", json={"is_active": False}, headers=headers)
        assert res.status_code == 400
        assert res.json()["error"]["code"] == "CANNOT_DEACTIVATE_COURT_ACTIVE_BOOKINGS"

        # Sân 1 vẫn active
        db_check = TestingSessionLocal()
        c1 = db_check.query(Court).filter(Court.id == 1).first()
        assert c1.is_active is True

        # Dọn dẹp
        b_clean = db_check.query(Booking).filter(Booking.id == booking_id).first()
        b_clean.status = "CANCELLED"
        b_clean.cancelled_at = datetime.now(timezone.utc)
        db_check.commit()
        db_check.close()

    def test_2_7_deactivate_court_cancels_pending_deposit_and_releases_slots(self, client, setup_db, monkeypatch):
        """
        YÊU CẦU: Tạm ngưng: nếu không có lịch DEPOSITED, hủy các lịch PENDING_DEPOSIT
        và nhả khung giờ trong cùng một transaction.
        """
        now_vn = datetime(2026, 12, 15, 0, 55, 30, tzinfo=timezone(timedelta(hours=7)))
        monkeypatch.setattr("app.api.v1.endpoints.courts.now_vn", lambda: now_vn)
        db = TestingSessionLocal()
        play_date = now_vn.date() + timedelta(days=1)
        start_at = datetime.combine(play_date, time(14, 0))

        # Đơn PENDING_DEPOSIT
        pb = Booking(
            user_id=4,
            court_id=3,
            play_date=play_date,
            start_at=start_at,
            status="PENDING_DEPOSIT",
            total_amount=120000,
            deposit_amount=36000,
            deposit_percent=30,
        )
        db.add(pb)
        db.flush()

        bs = BookingSlot(
            booking_id=pb.id,
            court_id=3,
            play_date=play_date,
            time_slot_id=9,  # 14:00 - 15:00
            base_price=120000,
            final_price=120000,
            multiplier=1.00,
            released_at=None,
        )
        db.add(bs)
        db.commit()
        pb_id = pb.id
        db.close()

        # Gọi PATCH tạm ngưng sân 3
        headers = get_token(user_id=3)
        res = client.patch("/api/v1/courts/3", json={"is_active": False}, headers=headers)
        assert res.status_code == 200
        assert res.json()["data"]["is_active"] is False

        # Kiểm tra đơn PENDING_DEPOSIT đã bị hủy và slot đã được nhả
        with TestingSessionLocal() as db_check:
            b_after = db_check.get(Booking, pb_id)
            assert b_after.status == "CANCELLED"
            assert b_after.cancel_reason == "Sân tạm ngưng hoạt động"
            slot_after = db_check.query(BookingSlot).filter(BookingSlot.booking_id == pb_id).one()
            assert b_after.cancelled_at == slot_after.released_at == now_vn.replace(tzinfo=None)

        detail = client.get(f"/api/v1/bookings/{pb_id}", headers=headers)
        assert detail.status_code == 200
        assert detail.json()["data"]["cancelled_at"] == "2026-12-14T17:55:30Z"

    def test_2_7_patch_rollback_on_error(self, client, setup_db, monkeypatch):
        """
        YÊU CẦU: Lỗi giữa chừng thì không thay đổi gì (Rollback).
        """
        db = TestingSessionLocal()
        court_orig = db.query(Court).filter(Court.id == 1).first()
        orig_name = court_orig.name
        db.close()

        # Giả lập lỗi khi commit
        def faulty_commit(self):
            raise RuntimeError("Mô phỏng lỗi DB commit giữa transaction!")

        monkeypatch.setattr(Session, "commit", faulty_commit)

        headers = get_token(user_id=3)
        with pytest.raises(RuntimeError):
            client.patch("/api/v1/courts/1", json={"name": "Tên Cần Rollback"}, headers=headers)

        # Kiểm tra tên sân không bị thay đổi
        db_check = TestingSessionLocal()
        court_after = db_check.query(Court).filter(Court.id == 1).first()
        assert court_after.name == orig_name
        db_check.close()


class TestPlayDateUsesVietnamToday:
    def test_future_check_uses_vietnam_date(self, client, setup_db, monkeypatch):
        """Đơn DEPOSITED chỉ chặn tạm ngưng khi play_date >= hôm nay (theo giờ VN)."""
        from app.api.v1.endpoints import courts as courts_module

        # Chính hàm today_vn phải trả ngày theo UTC+7, không phải ngày của OS
        assert courts_module.today_vn() == datetime.now(timezone(timedelta(hours=7))).date()

        play_date = date(2030, 1, 1)
        db = TestingSessionLocal()
        booking = Booking(
            user_id=4,
            court_id=10,
            play_date=play_date,
            start_at=datetime.combine(play_date, time(10, 0)),
            status="DEPOSITED",
            total_amount=200000,
            deposit_amount=60000,
            deposit_percent=30,
        )
        db.add(booking)
        db.commit()
        db.close()

        headers = get_token(user_id=6)  # Owner B sở hữu court 10

        # Hôm nay (VN) = đúng ngày chơi -> vẫn là lịch trong tương lai -> bị chặn
        monkeypatch.setattr(courts_module, "today_vn", lambda: play_date)
        res = client.patch("/api/v1/courts/10", json={"is_active": False}, headers=headers)
        assert res.status_code == 400
        assert res.json()["error"]["code"] == "CANNOT_DEACTIVATE_COURT_ACTIVE_BOOKINGS"

        # Hôm nay (VN) = ngày sau ngày chơi -> lịch đã qua -> không còn chặn
        monkeypatch.setattr(courts_module, "today_vn", lambda: play_date + timedelta(days=1))
        res = client.patch("/api/v1/courts/10", json={"is_active": False}, headers=headers)
        assert res.status_code == 200


# ==============================================================================
# SUBTASK 4 TESTS: DỊCH VỤ ĐI KÈM (2.11, 2.12, 2.13)
# ==============================================================================
class TestSubtask4Services:
    def test_2_11_list_services_only_active(self, client, setup_db):
        """2.11 Danh sách công khai chỉ hiện dịch vụ is_active = true."""
        res = client.get("/api/v1/facilities/1/services")
        assert res.status_code == 200
        data = res.json()["data"]
        assert [s["id"] for s in data] == [1, 2]
        assert all(s["is_active"] and s["facility_id"] == 1 for s in data)

    def test_2_11_list_services_inactive_or_missing_facility(self, client, setup_db):
        """2.11 Cơ sở ngưng hoạt động / không tồn tại trả về 404 FACILITY_NOT_FOUND."""
        for fid in (2, 9999):
            res = client.get(f"/api/v1/facilities/{fid}/services")
            assert res.status_code == 404
            assert res.json()["error"]["code"] == "FACILITY_NOT_FOUND"

    def test_2_12_create_service_success(self, client, setup_db):
        """2.12 Chủ cơ sở tạo dịch vụ mới, mặc định is_active = true."""
        body = {"name": "Thuê giày thể thao", "unit_price": 30000, "unit": "đôi/buổi"}
        res = client.post("/api/v1/facilities/1/services", json=body, headers=get_token(3))
        assert res.status_code == 201
        data = res.json()["data"]
        assert data["facility_id"] == 1
        assert data["unit_price"] == 30000
        assert data["is_active"] is True
        # Dịch vụ mới xuất hiện trong danh sách công khai
        listed = client.get("/api/v1/facilities/1/services").json()["data"]
        assert data["id"] in [s["id"] for s in listed]

    def test_2_12_create_service_negative_price_rejected(self, client, setup_db):
        """2.12 unit_price âm bị từ chối 422 VALIDATION_ERROR."""
        body = {"name": "Giá âm", "unit_price": -1, "unit": "cái"}
        res = client.post("/api/v1/facilities/1/services", json=body, headers=get_token(3))
        assert res.status_code == 422
        assert res.json()["error"]["code"] == "VALIDATION_ERROR"

    def test_2_12_create_service_other_owner_forbidden(self, client, setup_db):
        """2.12 Chủ khác tạo dịch vụ cho cơ sở không phải của mình bị 403."""
        body = {"name": "Xâm phạm", "unit_price": 1000, "unit": "cái"}
        res = client.post("/api/v1/facilities/1/services", json=body, headers=get_token(6))
        assert res.status_code == 403

    def test_2_12_create_service_customer_forbidden(self, client, setup_db):
        """2.12 Khách hàng không được tạo dịch vụ."""
        body = {"name": "Khách tạo", "unit_price": 1000, "unit": "cái"}
        res = client.post("/api/v1/facilities/1/services", json=body, headers=get_token(4))
        assert res.status_code == 403

    def test_2_13_update_service_success(self, client, setup_db):
        """2.13 Chủ cơ sở cập nhật đơn giá và tắt dịch vụ; dịch vụ tắt biến mất khỏi danh sách công khai."""
        res = client.patch("/api/v1/services/2", json={"unit_price": 12000, "is_active": False}, headers=get_token(3))
        assert res.status_code == 200
        data = res.json()["data"]
        assert data["unit_price"] == 12000
        assert data["is_active"] is False
        listed = client.get("/api/v1/facilities/1/services").json()["data"]
        assert 2 not in [s["id"] for s in listed]

    def test_2_13_update_service_negative_price_rejected(self, client, setup_db):
        """2.13 unit_price âm bị từ chối 422 và không đổi dữ liệu."""
        res = client.patch("/api/v1/services/1", json={"unit_price": -5000}, headers=get_token(3))
        assert res.status_code == 422
        assert res.json()["error"]["code"] == "VALIDATION_ERROR"
        listed = client.get("/api/v1/facilities/1/services").json()["data"]
        assert next(s for s in listed if s["id"] == 1)["unit_price"] == 20000

    def test_2_13_update_service_other_owner_forbidden(self, client, setup_db):
        """2.13 Chủ khác sửa dịch vụ của cơ sở không phải của mình bị 403."""
        res = client.patch("/api/v1/services/1", json={"unit_price": 1}, headers=get_token(6))
        assert res.status_code == 403

    def test_2_13_update_service_not_found(self, client, setup_db):
        """2.13 Dịch vụ không tồn tại trả về 404."""
        res = client.patch("/api/v1/services/9999", json={"unit_price": 1}, headers=get_token(3))
        assert res.status_code == 404


# ==============================================================================
# CẬP NHẬT THÔNG TIN CƠ SỞ THỂ THAO (PATCH /api/v1/facilities/{id})
# ==============================================================================
@pytest.fixture
def editable_facility(setup_db):
    db = TestingSessionLocal()
    fac = Facility(
        id=201,
        owner_id=3,
        name="Cơ Sở Ban Đầu",
        address="10 Đường Cũ",
        city="Hồ Chí Minh",
        district="Quận 1",
        latitude=10.77,
        longitude=106.70,
        open_time=time(6, 0),
        close_time=time(22, 0),
        description="Mô tả ban đầu",
        is_active=True,
    )
    db.add(fac)
    db.commit()
    db.close()
    yield 201
    db = TestingSessionLocal()
    db.query(Facility).filter(Facility.id == 201).delete(synchronize_session=False)
    db.commit()
    db.close()


class TestUpdateFacility:
    def test_update_facility_all_fields_success(self, client, editable_facility):
        """Chủ cơ sở sửa toàn bộ thông tin cơ sở, trả về đúng cấu trúc như mục 2.3."""
        body = {
            "name": "Cơ Sở Đã Cập Nhật",
            "address": "99 Đường Mới, Phường 5",
            "city": "Hà Nội",
            "district": "Quận Cầu Giấy",
            "latitude": 21.0362,
            "longitude": 105.7906,
            "open_time": "05:30:00",
            "close_time": "23:00:00",
            "description": "Mô tả mới chi tiết",
        }
        res = client.patch(f"/api/v1/facilities/{editable_facility}", json=body, headers=get_token(3))
        assert res.status_code == 200
        payload = res.json()
        assert payload["success"] is True
        data = payload["data"]
        assert set(data.keys()) == {
            "id",
            "name",
            "owner_id",
            "address",
            "city",
            "district",
            "latitude",
            "longitude",
            "open_time",
            "close_time",
            "description",
            "is_active",
        }
        assert data["id"] == editable_facility
        assert data["owner_id"] == 3
        assert data["name"] == body["name"]
        assert data["address"] == body["address"]
        assert data["city"] == body["city"]
        assert data["district"] == body["district"]
        assert data["latitude"] == pytest.approx(body["latitude"])
        assert data["longitude"] == pytest.approx(body["longitude"])
        assert data["open_time"] == body["open_time"]
        assert data["close_time"] == body["close_time"]
        assert data["description"] == body["description"]
        assert data["is_active"] is True

        detail = client.get(f"/api/v1/facilities/{editable_facility}").json()["data"]
        assert detail["name"] == body["name"]
        assert detail["open_time"] == "05:30:00"

    def test_update_facility_partial_fields_keeps_others(self, client, editable_facility):
        """Sửa một phần các trường thì các trường không gửi giữ nguyên."""
        res = client.patch(
            f"/api/v1/facilities/{editable_facility}",
            json={"name": "Tên Mới", "description": "Mô tả mới"},
            headers=get_token(3),
        )
        assert res.status_code == 200
        data = res.json()["data"]
        assert data["name"] == "Tên Mới"
        assert data["description"] == "Mô tả mới"
        assert data["address"] == "10 Đường Cũ"
        assert data["city"] == "Hồ Chí Minh"
        assert data["district"] == "Quận 1"
        assert data["open_time"] == "06:00:00"
        assert data["close_time"] == "22:00:00"

    def test_update_facility_clear_nullable_fields(self, client, editable_facility):
        """Truyền null cho các trường không bắt buộc sẽ xóa giá trị về null."""
        res = client.patch(
            f"/api/v1/facilities/{editable_facility}",
            json={"district": None, "latitude": None, "longitude": None, "description": None},
            headers=get_token(3),
        )
        assert res.status_code == 200
        data = res.json()["data"]
        assert data["district"] is None
        assert data["latitude"] is None
        assert data["longitude"] is None
        assert data["description"] is None

    def test_update_facility_other_owner_forbidden(self, client, editable_facility):
        """Chủ sân khác không được sửa cơ sở không thuộc quyền sở hữu."""
        res = client.patch(
            f"/api/v1/facilities/{editable_facility}",
            json={"name": "Xâm phạm"},
            headers=get_token(6),
        )
        assert res.status_code == 403
        assert res.json()["error"]["code"] == "AUTH_FORBIDDEN"
        detail = client.get(f"/api/v1/facilities/{editable_facility}").json()["data"]
        assert detail["name"] == "Cơ Sở Ban Đầu"

    def test_update_facility_customer_forbidden(self, client, editable_facility):
        """Khách hàng không được sửa cơ sở."""
        res = client.patch(
            f"/api/v1/facilities/{editable_facility}",
            json={"name": "Khách sửa"},
            headers=get_token(4),
        )
        assert res.status_code == 403
        assert res.json()["error"]["code"] == "AUTH_FORBIDDEN"

    def test_update_facility_unauthenticated(self, client, editable_facility):
        """Chưa đăng nhập bị từ chối 401."""
        res = client.patch(f"/api/v1/facilities/{editable_facility}", json={"name": "Ẩn danh"})
        assert res.status_code == 401

    def test_update_facility_not_found(self, client, setup_db):
        """Cơ sở không tồn tại trả về 404."""
        res = client.patch("/api/v1/facilities/9999", json={"name": "Không tồn tại"}, headers=get_token(3))
        assert res.status_code == 404

    def test_update_facility_invalid_times_both(self, client, editable_facility):
        """open_time >= close_time khi gửi cả hai trả về 422 VALIDATION_ERROR."""
        res = client.patch(
            f"/api/v1/facilities/{editable_facility}",
            json={"open_time": "22:00:00", "close_time": "06:00:00"},
            headers=get_token(3),
        )
        assert res.status_code == 422
        assert res.json()["error"]["code"] == "VALIDATION_ERROR"

    @pytest.mark.parametrize(
        "body",
        [
            {"open_time": "22:00:00"},
            {"close_time": "06:00:00"},
        ],
    )
    def test_update_facility_invalid_times_partial(self, client, editable_facility, body):
        """Chỉ gửi open_time hoặc close_time nhưng vi phạm open_time < close_time với giờ hiện tại trả về 422."""
        res = client.patch(f"/api/v1/facilities/{editable_facility}", json=body, headers=get_token(3))
        assert res.status_code == 422
        assert res.json()["error"]["code"] == "VALIDATION_ERROR"

    @pytest.mark.parametrize("field", ["name", "address", "city", "open_time", "close_time"])
    def test_update_facility_null_required_field_rejected(self, client, editable_facility, field):
        """Truyền null cho trường bắt buộc trả về 422 VALIDATION_ERROR."""
        res = client.patch(
            f"/api/v1/facilities/{editable_facility}",
            json={field: None},
            headers=get_token(3),
        )
        assert res.status_code == 422
        assert res.json()["error"]["code"] == "VALIDATION_ERROR"

    @pytest.mark.parametrize(
        "body",
        [
            {"latitude": 91},
            {"latitude": -91},
            {"longitude": 181},
            {"longitude": -181},
        ],
    )
    def test_update_facility_invalid_coordinates(self, client, editable_facility, body):
        """Tọa độ ngoài phạm vi hợp lệ trả về 422 VALIDATION_ERROR."""
        res = client.patch(
            f"/api/v1/facilities/{editable_facility}",
            json=body,
            headers=get_token(3),
        )
        assert res.status_code == 422
        assert res.json()["error"]["code"] == "VALIDATION_ERROR"
