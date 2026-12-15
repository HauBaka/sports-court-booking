"""Kịch bản đánh giá sân (docs/test-scenarios.md mục 8, nhóm REV). Chạy trên CSDL vừa nạp seed S2, S3, S4.
Ca cần đơn COMPLETED tự đặt, cọc rồi giả lập giờ để chủ sân kết toán (4.3). Chạy lại phải nạp lại seed."""
from .helpers import API, OWNER, OWNER2, auth, book, day_v, deposit, new_customer, wait_for
from .test_scenarios_cancel_settle import complete, error_code, set_now

V = day_v()
CUSTOMER_C, CUSTOMER_D = "customer.c@scb.vn", "customer.d@scb.vn"  # đơn 6 của C do seed S5 thêm, chưa có đánh giá


def review(client, headers, booking_id, **body):
    return client.post(f"{API}/bookings/{booking_id}/review", headers=headers, json=body)


def booking_review(client, headers, booking_id):
    return client.get(f"{API}/bookings/{booking_id}", headers=headers).json()["data"]["review"]


def completed(client, monkeypatch, headers, owner, slots):
    """Đặt và cọc từng (sân, giờ) ngày V, giả lập giờ sau khung cuối rồi chủ sân kết toán. Trả danh sách id đơn."""
    ids = []
    for court_id, hour in slots:
        booking_id = book(client, headers, court_id, V, [hour]).json()["data"]["booking_id"]
        assert deposit(client, headers, booking_id).status_code == 200
        ids.append(booking_id)
    set_now(monkeypatch, ids[-1], -1)
    owner_headers = auth(client, owner)
    for booking_id in ids:
        assert complete(client, owner_headers, booking_id).status_code == 200
    return ids


def facility(client, facility_id):
    return client.get(f"{API}/facilities/{facility_id}").json()["data"]


@wait_for("SCB-288", "SCB-289")
def test_rev_01_danh_gia_don_hoan_tat(client):
    headers = auth(client, CUSTOMER_C)
    res = review(client, headers, 6, rating=5, comment="Sân sạch, ánh sáng tốt.")
    assert res.status_code == 201, res.text
    data = res.json()["data"]
    assert data["booking_id"] == 6
    assert data["rating"] == 5
    assert data["created_at"]
    saved = booking_review(client, headers, 6)
    assert saved["rating"] == 5
    assert saved["comment"] == "Sân sạch, ánh sáng tốt."
    reviews = client.get(f"{API}/facilities/1/reviews", params={"limit": 100}).json()["data"]
    mine = next(r for r in reviews if r["id"] == data["id"])
    assert mine["reviewer_name"] == "Vũ Khách C"


@wait_for("SCB-288", "SCB-289")
def test_rev_02_don_chua_hoan_tat(client):
    for email, booking_id in ((CUSTOMER_C, 3), (CUSTOMER_D, 5)):
        headers = auth(client, email)
        res = review(client, headers, booking_id, rating=4)
        assert res.status_code == 400, f"đơn {booking_id}"
        assert error_code(res) == "BOOKING_NOT_COMPLETED"
        assert booking_review(client, headers, booking_id) is None


@wait_for("SCB-288", "SCB-289")
def test_rev_03_danh_gia_lan_2(client, monkeypatch):
    headers = auth(client, new_customer(client, 100000, "rev03"))
    [booking_id] = completed(client, monkeypatch, headers, OWNER, [(2, 6)])
    assert review(client, headers, booking_id, rating=4).status_code == 201
    res = review(client, headers, booking_id, rating=1)
    assert res.status_code == 409
    assert error_code(res) == "REVIEW_ALREADY_EXISTS"
    assert booking_review(client, headers, booking_id)["rating"] == 4


@wait_for("SCB-288", "SCB-289")
def test_rev_04_rating_sai(client, monkeypatch):
    headers = auth(client, new_customer(client, 100000, "rev04"))
    [booking_id] = completed(client, monkeypatch, headers, OWNER, [(2, 7)])
    for rating in (0, 6, 4.5, 5.0, "5", True, None):
        res = review(client, headers, booking_id, rating=rating)
        assert res.status_code == 422, f"rating {rating}"
        assert error_code(res) == "RATING_INVALID"
    res = review(client, headers, booking_id, comment="Thiếu điểm")
    assert res.status_code == 422
    assert error_code(res) == "VALIDATION_ERROR"
    assert booking_review(client, headers, booking_id) is None


@wait_for("SCB-288", "SCB-289")
def test_rev_05_diem_trung_binh_co_so(client, monkeypatch):
    before = facility(client, 2)
    assert before["avg_rating"] is None
    assert before["review_count"] == 0

    headers = auth(client, new_customer(client, 300000, "rev05"))
    # hai sân con của cơ sở 2, điểm 5, 4, 4, 4: trung bình 4,25 làm tròn thành 4,3
    a, b, c, d = completed(client, monkeypatch, headers, OWNER2, [(4, 7), (4, 8), (5, 7), (5, 8)])

    ids = {}
    for booking_id, rating in ((a, 5), (b, 4)):
        res = review(client, headers, booking_id, rating=rating)
        assert res.status_code == 201, res.text
        ids[booking_id] = res.json()["data"]["id"]
    two = facility(client, 2)
    assert two["avg_rating"] == 4.5
    assert two["review_count"] == 2

    for booking_id in (c, d):
        res = review(client, headers, booking_id, rating=4)
        assert res.status_code == 201, res.text
        ids[booking_id] = res.json()["data"]["id"]
    four = facility(client, 2)
    assert four["avg_rating"] == 4.3  # (5 + 4 + 4 + 4) / 4 = 4,25
    assert four["review_count"] == 4
    listed = next(f for f in client.get(f"{API}/facilities", params={"limit": 100}).json()["data"] if f["id"] == 2)
    assert (listed["avg_rating"], listed["review_count"]) == (4.3, 4)

    res = client.get(f"{API}/facilities/2/reviews").json()
    assert res["meta"]["total"] == 4
    assert [r["id"] for r in res["data"]] == [ids[d], ids[c], ids[b], ids[a]]


@wait_for("SCB-288", "SCB-289")
def test_rev_06_khong_phai_chu_don(client, monkeypatch):
    headers = auth(client, new_customer(client, 100000, "rev06"))
    [booking_id] = completed(client, monkeypatch, headers, OWNER, [(2, 8)])
    for email in (CUSTOMER_C, OWNER, OWNER2):  # OWNER là chủ cơ sở 1 nơi có đơn, vẫn không phải chủ đơn
        res = review(client, auth(client, email), booking_id, rating=5)
        assert res.status_code == 403, email
        assert error_code(res) == "AUTH_FORBIDDEN"
    assert booking_review(client, headers, booking_id) is None
