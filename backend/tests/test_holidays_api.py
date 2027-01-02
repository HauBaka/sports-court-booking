# pyright: reportGeneralTypeIssues=false, reportAttributeAccessIssue=false
from datetime import date
from decimal import Decimal

import pytest
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.models.pricing import Holiday, PricingRule
from tests.db_support import (
    ADMIN_ID,
    CUSTOMER_ID,
    OWNER_A_ID,
    TestingSessionLocal,
    api_client,
    auth_header,
)


@pytest.fixture(scope="module")
def client():
    yield from api_client()


def add_holiday(name: str, holiday_date: date) -> None:
    db = TestingSessionLocal()
    db.add(Holiday(name=name, holiday_date=holiday_date, recurring_yearly=True))
    db.commit()
    db.close()


def count_holidays_on(holiday_date: date) -> int:
    db = TestingSessionLocal()
    n = db.query(Holiday).filter(Holiday.holiday_date == holiday_date).count()
    db.close()
    return n


def get_holiday_id(holiday_date: date) -> int:
    db = TestingSessionLocal()
    try:
        holiday = db.query(Holiday).filter(Holiday.holiday_date == holiday_date).first()
        assert holiday is not None
        return holiday.id
    finally:
        db.close()


class TestListHolidays:
    def test_khach_hang_da_dang_nhap_xem_duoc_va_sap_xep_theo_ngay(self, client):
        add_holiday("Quốc Khánh", date(2027, 9, 2))
        add_holiday("Tết Dương Lịch", date(2027, 1, 1))

        res = client.get("/api/v1/holidays", headers=auth_header(CUSTOMER_ID))

        assert res.status_code == 200
        body = res.json()
        assert body["success"] is True
        assert body["message"] == "Lấy danh mục ngày lễ thành công."
        dates = [h["holiday_date"] for h in body["data"]]
        assert dates == sorted(dates)
        assert "2027-01-01" in dates and "2027-09-02" in dates
        first = next(h for h in body["data"] if h["holiday_date"] == "2027-01-01")
        assert first["name"] == "Tết Dương Lịch"
        assert first["recurring_yearly"] is True
        assert set(first) == {"id", "name", "holiday_date", "recurring_yearly"}

    @pytest.mark.parametrize("user_id", [ADMIN_ID, OWNER_A_ID, CUSTOMER_ID])
    def test_moi_vai_tro_da_dang_nhap_deu_goi_duoc(self, client, user_id):
        res = client.get("/api/v1/holidays", headers=auth_header(user_id))
        assert res.status_code == 200

    def test_chua_dang_nhap_bi_401(self, client):
        res = client.get("/api/v1/holidays")
        assert res.status_code == 401
        assert res.json()["success"] is False


class TestCreateHoliday:
    BODY = {"name": "Giỗ Tổ Hùng Vương", "holiday_date": "2027-04-06", "recurring_yearly": True}

    def test_admin_tao_thanh_cong_va_xuat_hien_trong_danh_sach(self, client):
        res = client.post("/api/v1/admin/holidays", json=self.BODY, headers=auth_header(ADMIN_ID))

        assert res.status_code == 201
        assert res.json()["message"] == "Thêm ngày lễ mới thành công."
        data = res.json()["data"]
        assert data["name"] == "Giỗ Tổ Hùng Vương"
        assert data["holiday_date"] == "2027-04-06"
        assert data["recurring_yearly"] is True
        assert isinstance(data["id"], int)

        listed = client.get("/api/v1/holidays", headers=auth_header(CUSTOMER_ID)).json()["data"]
        assert "2027-04-06" in [h["holiday_date"] for h in listed]

    def test_recurring_yearly_mac_dinh_la_false(self, client):
        body = {"name": "Ngày lễ riêng", "holiday_date": "2027-06-15"}
        res = client.post("/api/v1/admin/holidays", json=body, headers=auth_header(ADMIN_ID))
        assert res.status_code == 201
        assert res.json()["data"]["recurring_yearly"] is False

    def test_trung_holiday_date_tra_409_va_khong_tao_them(self, client):
        body = {"name": "Quốc Tế Lao Động", "holiday_date": "2027-05-01", "recurring_yearly": True}
        first = client.post("/api/v1/admin/holidays", json=body, headers=auth_header(ADMIN_ID))
        assert first.status_code == 201

        again = client.post("/api/v1/admin/holidays", json={**body, "name": "Tên khác"}, headers=auth_header(ADMIN_ID))

        assert again.status_code == 409
        assert again.json()["error"]["code"] == "HOLIDAY_DATE_EXISTS"
        assert count_holidays_on(date(2027, 5, 1)) == 1

    def test_hai_request_cung_ngay_song_song_dung_unique_van_ra_409(self, client, monkeypatch):
        """Bước kiểm tra trước lọt (chưa có ngày này) nhưng commit đụng UNIQUE của DB: phải là 409, không phải 500."""

        def commit_dung_unique(self):
            raise IntegrityError("INSERT INTO holidays", {}, Exception("UNIQUE constraint failed: holidays.holiday_date"))

        monkeypatch.setattr(Session, "commit", commit_dung_unique)
        body = {"name": "Chạy đua", "holiday_date": "2027-09-09"}
        res = client.post("/api/v1/admin/holidays", json=body, headers=auth_header(ADMIN_ID))
        monkeypatch.undo()

        assert res.status_code == 409
        assert res.json()["error"]["code"] == "HOLIDAY_DATE_EXISTS"
        assert count_holidays_on(date(2027, 9, 9)) == 0

    def test_chu_san_bi_403(self, client):
        body = {"name": "Lễ của chủ sân", "holiday_date": "2027-07-01"}
        res = client.post("/api/v1/admin/holidays", json=body, headers=auth_header(OWNER_A_ID))
        assert res.status_code == 403
        assert res.json()["error"]["code"] == "AUTH_FORBIDDEN"
        assert count_holidays_on(date(2027, 7, 1)) == 0

    def test_khach_hang_bi_403(self, client):
        body = {"name": "Lễ của khách", "holiday_date": "2027-07-02"}
        res = client.post("/api/v1/admin/holidays", json=body, headers=auth_header(CUSTOMER_ID))
        assert res.status_code == 403
        assert count_holidays_on(date(2027, 7, 2)) == 0

    def test_chua_dang_nhap_bi_401(self, client):
        res = client.post("/api/v1/admin/holidays", json=self.BODY)
        assert res.status_code == 401

    @pytest.mark.parametrize(
        "body",
        [
            {"holiday_date": "2027-08-01"},
            {"name": "", "holiday_date": "2027-08-01"},
            {"name": "Sai ngày", "holiday_date": "không-phải-ngày"},
            {"name": "Thiếu ngày"},
        ],
    )
    def test_du_lieu_sai_tra_422(self, client, body):
        res = client.post("/api/v1/admin/holidays", json=body, headers=auth_header(ADMIN_ID))
        assert res.status_code == 422
        assert res.json()["error"]["code"] == "VALIDATION_ERROR"


class TestUpdateHoliday:
    def get_holiday_id(self, holiday_date: date) -> int:
        db = TestingSessionLocal()
        try:
            holiday = db.query(Holiday).filter(Holiday.holiday_date == holiday_date).first()
            assert holiday is not None
            return holiday.id
        finally:
            db.close()

    def test_chi_sua_ngay_va_giu_nguyen_cac_truong_khac(self, client):
        add_holiday("Quốc khánh", date(2028, 9, 3))
        holiday_id = get_holiday_id(date(2028, 9, 3))

        res = client.patch(
            f"/api/v1/admin/holidays/{holiday_id}",
            json={"holiday_date": "2028-09-02"},
            headers=auth_header(ADMIN_ID),
        )

        assert res.status_code == 200
        assert res.json()["message"] == "Cập nhật ngày lễ thành công."
        assert res.json()["data"] == {
            "id": holiday_id,
            "name": "Quốc khánh",
            "holiday_date": "2028-09-02",
            "recurring_yearly": True,
        }

    def test_cap_nhat_nhieu_truong_va_giu_nguyen_truong_bo_qua(self, client):
        add_holiday("Tên cũ", date(2028, 10, 1))
        holiday_id = get_holiday_id(date(2028, 10, 1))

        res = client.patch(
            f"/api/v1/admin/holidays/{holiday_id}",
            json={"name": "Tên mới", "recurring_yearly": False},
            headers=auth_header(ADMIN_ID),
        )

        assert res.status_code == 200
        assert res.json()["data"] == {
            "id": holiday_id,
            "name": "Tên mới",
            "holiday_date": "2028-10-01",
            "recurring_yearly": False,
        }

    def test_gui_lai_ngay_hien_tai_va_sua_ten_van_thanh_cong(self, client):
        add_holiday("Tên cũ", date(2028, 10, 2))
        holiday_id = get_holiday_id(date(2028, 10, 2))

        res = client.patch(
            f"/api/v1/admin/holidays/{holiday_id}",
            json={"name": "Tên mới", "holiday_date": "2028-10-02"},
            headers=auth_header(ADMIN_ID),
        )

        assert res.status_code == 200
        assert res.json()["data"] == {
            "id": holiday_id,
            "name": "Tên mới",
            "holiday_date": "2028-10-02",
            "recurring_yearly": True,
        }

    def test_ngay_trung_tra_409_va_khong_thay_doi_du_lieu(self, client):
        add_holiday("Ngày A", date(2028, 11, 1))
        add_holiday("Ngày B", date(2028, 11, 2))
        holiday_id = get_holiday_id(date(2028, 11, 1))

        res = client.patch(
            f"/api/v1/admin/holidays/{holiday_id}",
            json={"name": "Tên đã sửa", "holiday_date": "2028-11-02"},
            headers=auth_header(ADMIN_ID),
        )

        assert res.status_code == 409
        assert res.json()["error"]["code"] == "HOLIDAY_DATE_EXISTS"

        db = TestingSessionLocal()
        try:
            unchanged = db.query(Holiday).filter(Holiday.id == holiday_id).first()
            assert unchanged.name == "Ngày A"
            assert unchanged.holiday_date == date(2028, 11, 1)
            assert unchanged.recurring_yearly is True
        finally:
            db.close()

    def test_id_khong_ton_tai_tra_404(self, client):
        res = client.patch(
            "/api/v1/admin/holidays/999999",
            json={"name": "Tên mới"},
            headers=auth_header(ADMIN_ID),
        )

        assert res.status_code == 404
        assert res.json()["error"]["code"] == "HOLIDAY_NOT_FOUND"

    @pytest.mark.parametrize(
        ("user_id", "holiday_date"),
        [
            (OWNER_A_ID, date(2028, 12, 1)),
            (CUSTOMER_ID, date(2028, 12, 2)),
        ],
    )
    def test_chi_admin_duoc_cap_nhat(self, client, user_id, holiday_date):
        add_holiday("Lễ phân quyền", holiday_date)
        holiday_id = get_holiday_id(holiday_date)

        res = client.patch(
            f"/api/v1/admin/holidays/{holiday_id}",
            json={"name": "Tên mới"},
            headers=auth_header(user_id),
        )

        assert res.status_code == 403
        assert res.json()["error"]["code"] == "AUTH_FORBIDDEN"

    def test_chua_dang_nhap_tra_401(self, client):
        res = client.patch(
            "/api/v1/admin/holidays/1",
            json={"name": "Tên mới"},
        )

        assert res.status_code == 401

    @pytest.mark.parametrize(
        ("body", "holiday_date"),
        [
            ({}, date(2029, 1, 1)),
            ({"name": ""}, date(2029, 1, 2)),
            ({"name": None}, date(2029, 1, 3)),
            ({"holiday_date": "không-phải-ngày"}, date(2029, 1, 4)),
            ({"recurring_yearly": None}, date(2029, 1, 5)),
            ({"holiday_date": None}, date(2029, 1, 6)),
        ],
    )
    def test_body_khong_hop_le_tra_422_va_khong_doi_du_lieu(
        self, client, body, holiday_date
    ):
        add_holiday("Lễ không đổi", holiday_date)
        holiday_id = get_holiday_id(holiday_date)

        res = client.patch(
            f"/api/v1/admin/holidays/{holiday_id}",
            json=body,
            headers=auth_header(ADMIN_ID),
        )

        assert res.status_code == 422

        db = TestingSessionLocal()
        try:
            unchanged = db.query(Holiday).filter(Holiday.id == holiday_id).first()
            assert unchanged.name == "Lễ không đổi"
            assert unchanged.holiday_date == holiday_date
            assert unchanged.recurring_yearly is True
        finally:
            db.close()


class TestDeleteHoliday:
    def get_holiday_id(self, holiday_date: date) -> int:
        db = TestingSessionLocal()
        try:
            holiday = db.query(Holiday).filter(Holiday.holiday_date == holiday_date).first()
            assert holiday is not None
            return holiday.id
        finally:
            db.close()

    def test_xoa_thanh_cong_va_ngay_le_khac_khong_doi(self, client):
        add_holiday("Quốc khánh", date(2029, 9, 2))
        add_holiday("Ngày thử nghiệm", date(2029, 5, 20))
        target_id = get_holiday_id(date(2029, 5, 20))
        other_id = get_holiday_id(date(2029, 9, 2))

        res = client.delete(
            f"/api/v1/admin/holidays/{target_id}",
            headers=auth_header(ADMIN_ID),
        )

        assert res.status_code == 200
        assert res.json() == {
            "success": True,
            "message": "Xóa ngày lễ thành công.",
            "data": None,
        }

        listed = client.get(
            "/api/v1/holidays",
            headers=auth_header(CUSTOMER_ID),
        ).json()["data"]
        remaining_ids = {holiday["id"] for holiday in listed}

        assert target_id not in remaining_ids
        assert other_id in remaining_ids
        assert next(h for h in listed if h["id"] == other_id) == {
            "id": other_id,
            "name": "Quốc khánh",
            "holiday_date": "2029-09-02",
            "recurring_yearly": True,
        }

    def test_id_khong_ton_tai_tra_404(self, client):
        res = client.delete(
            "/api/v1/admin/holidays/999999",
            headers=auth_header(ADMIN_ID),
        )

        assert res.status_code == 404
        assert res.json()["error"]["code"] == "HOLIDAY_NOT_FOUND"

    @pytest.mark.parametrize(
        ("user_id", "holiday_date"),
        [
            (OWNER_A_ID, date(2029, 6, 1)),
            (CUSTOMER_ID, date(2029, 6, 2)),
        ],
    )
    def test_chi_admin_duoc_xoa(self, client, user_id, holiday_date):
        add_holiday("Ngày giữ lại", holiday_date)
        holiday_id = get_holiday_id(holiday_date)

        res = client.delete(
            f"/api/v1/admin/holidays/{holiday_id}",
            headers=auth_header(user_id),
        )

        assert res.status_code == 403
        assert res.json()["error"]["code"] == "AUTH_FORBIDDEN"
        assert count_holidays_on(holiday_date) == 1

    def test_chua_dang_nhap_tra_401(self, client):
        res = client.delete("/api/v1/admin/holidays/1")
        assert res.status_code == 401

    def test_tu_choi_xoa_ngay_le_dang_duoc_quy_tac_gia_su_dung(self, client):
        add_holiday("Ngày có quy tắc giá", date(2029, 7, 1))
        holiday_id = get_holiday_id(date(2029, 7, 1))

        db = TestingSessionLocal()
        try:
            db.add(
                PricingRule(
                    name="Giá ngày lễ",
                    rule_type="HOLIDAY",
                    multiplier=Decimal("1.50"),
                    holiday_id=holiday_id,
                )
            )
            db.commit()
        finally:
            db.close()

        res = client.delete(
            f"/api/v1/admin/holidays/{holiday_id}",
            headers=auth_header(ADMIN_ID),
        )

        assert res.status_code == 409
        assert res.json()["error"]["code"] == "HOLIDAY_IN_USE"
        assert count_holidays_on(date(2029, 7, 1)) == 1
