"""Kịch bản ghép đội 6.1 đến 6.5 (docs/test-scenarios.md mục 7). Chạy trên CSDL vừa nạp seed S2, S3.
Mỗi ca dùng một khung giờ riêng của ngày U (ca đồng thời: U + 14). Chạy lại phải nạp lại seed."""
from concurrent.futures import ThreadPoolExecutor
from datetime import timedelta
from time import sleep

import pytest
from sqlalchemy import text

from app.core.database import engine

from .helpers import (
    API, CUSTOMER_A, CUSTOMER_B, auth, book, booking_status, day_u, deposit, new_customer, scalar,
)

U = day_u()
CONCURRENCY_DAY = U + timedelta(days=14)  # ngày riêng cho các ca đồng thời, không đụng khung giờ ca khác
CUSTOMER_B_ID = 6


def create_post(client, headers, booking_id, players_needed=2):
    return client.post(f"{API}/team-posts", headers=headers, json={
        "booking_id": booking_id, "title": "Tìm bạn đánh đôi", "players_needed": players_needed,
    })


def apply(client, headers, post_id):
    return client.post(f"{API}/team-posts/{post_id}/applications", headers=headers, json={"message": "Xin tham gia"})


def applications(client, headers, post_id):
    return client.get(f"{API}/team-posts/{post_id}/applications", headers=headers)


def posts(client, status):
    return client.get(f"{API}/team-posts", params={"status": status, "limit": 100}).json()["data"]


def deposited_booking(client, prefix, hour, play_date=U):
    """Khách mới đặt sân 1 rồi cọc."""
    headers = auth(client, new_customer(client, 100000, prefix))
    booking_id = book(client, headers, 1, play_date, [hour]).json()["data"]["booking_id"]
    assert deposit(client, headers, booking_id).status_code == 200
    return headers, booking_id


def poster(client, prefix, hour, players_needed=2, play_date=U):
    """Khách mới đặt sân 1, cọc, rồi tạo bài."""
    headers, booking_id = deposited_booking(client, prefix, hour, play_date)
    res = create_post(client, headers, booking_id, players_needed)
    assert res.status_code == 201
    return headers, booking_id, res.json()["data"]["id"]


def error_code(res):
    return res.json()["error"]["code"]


def outcomes(responses):
    """(status, mã lỗi) của từng response, đã sắp xếp."""
    return sorted((res.status_code, "" if res.is_success else error_code(res)) for res in responses)


def run_while_locked(table, row_id, *groups):
    """
    Test giữ khóa một dòng, gửi các request (nhóm sau gửi sau nhóm trước) rồi mới nhả khóa. Nhờ vậy mọi
    request đã qua bước xác thực và đang chờ khóa trước khi có request nào ghi được. Trả response theo thứ tự gửi.
    """
    with ThreadPoolExecutor(max_workers=sum(map(len, groups))) as executor:
        with engine.connect() as conn:  # ra khỏi khối là nhả khóa, kể cả khi assert lỗi
            conn.execute(text(f"SELECT id FROM {table} WHERE id = :id FOR UPDATE"), {"id": row_id})
            futures = []
            for calls in groups:
                futures += [executor.submit(call) for call in calls]
                sleep(1)
            assert not any(future.done() for future in futures), "request không chờ khóa"
        return [future.result(timeout=30) for future in futures]


def applicants(client, prefix, count):
    return [auth(client, new_customer(client, 1000, f"{prefix}{i}")) for i in range(count)]


def application_status(app_id):
    return scalar("SELECT status FROM team_post_applications WHERE id = :a", a=app_id)


def test_ghep_01_tao_bai_tu_don_da_coc(client):
    _, _, post_id = poster(client, "ghep01", 9)
    assert scalar("SELECT status FROM team_posts WHERE id = :p", p=post_id) == "OPEN"
    assert post_id in [p["id"] for p in posts(client, "OPEN")]


def test_ghep_02_tao_bai_tu_don_chua_coc(client):
    a = auth(client, CUSTOMER_A)
    booking_id = book(client, a, 1, U, [10]).json()["data"]["booking_id"]
    res = create_post(client, a, booking_id)
    assert res.status_code == 400
    assert error_code(res) == "BOOKING_NOT_DEPOSITED"
    assert scalar("SELECT COUNT(*) FROM team_posts WHERE booking_id = :b", b=booking_id) == 0


def test_ghep_03_tao_bai_tu_don_nguoi_khac(client):
    res = create_post(client, auth(client, CUSTOMER_A), 1)
    assert res.status_code == 403
    assert error_code(res) == "AUTH_FORBIDDEN"
    assert scalar("SELECT COUNT(*) FROM team_posts WHERE booking_id = 1 AND user_id <> :b", b=CUSTOMER_B_ID) == 0


def test_ghep_04_ung_tuyen_va_xem_ung_vien(client):
    headers, _, post_id = poster(client, "ghep04", 11)
    res = apply(client, auth(client, CUSTOMER_B), post_id)
    assert res.status_code == 201
    assert res.json()["data"]["status"] == "PENDING"
    listed = applications(client, headers, post_id)
    assert listed.status_code == 200
    assert CUSTOMER_B_ID in [a["user_id"] for a in listed.json()["data"]]


def test_ghep_05_tu_ung_tuyen(client):
    headers, _, post_id = poster(client, "ghep05", 12)
    res = apply(client, headers, post_id)
    assert res.status_code == 400
    assert error_code(res) == "CANNOT_APPLY_OWN_POST"


def test_ghep_06_ung_tuyen_trung(client):
    _, _, post_id = poster(client, "ghep06", 13)
    b = auth(client, CUSTOMER_B)
    assert apply(client, b, post_id).status_code == 201
    res = apply(client, b, post_id)
    assert res.status_code == 409
    assert error_code(res) == "APPLICATION_ALREADY_EXISTS"
    assert scalar("SELECT COUNT(*) FROM team_post_applications WHERE post_id = :p", p=post_id) == 1


def test_ghep_07_duyet_du_nguoi_thi_dong_bai(client):
    headers, _, post_id = poster(client, "ghep07", 14, players_needed=1)
    app_id = apply(client, auth(client, CUSTOMER_B), post_id).json()["data"]["id"]
    res = client.patch(f"{API}/team-posts/{post_id}/applications/{app_id}", headers=headers, json={"status": "ACCEPTED"})
    assert res.status_code == 200
    assert res.json()["data"]["status"] == "ACCEPTED"
    assert scalar("SELECT status FROM team_posts WHERE id = :p", p=post_id) == "CLOSED"
    late = apply(client, auth(client, CUSTOMER_A), post_id)
    assert late.status_code == 400
    assert error_code(late) == "TEAM_POST_CLOSED"


def test_ghep_08_nguoi_khac_duyet_hoac_xem_ung_vien(client):
    _, _, post_id = poster(client, "ghep08", 15)
    app_id = apply(client, auth(client, CUSTOMER_B), post_id).json()["data"]["id"]
    a = auth(client, CUSTOMER_A)
    res = client.patch(f"{API}/team-posts/{post_id}/applications/{app_id}", headers=a, json={"status": "ACCEPTED"})
    assert res.status_code == 403
    assert error_code(res) == "AUTH_FORBIDDEN"
    res = applications(client, a, post_id)
    assert res.status_code == 403
    assert error_code(res) == "AUTH_FORBIDDEN"
    assert application_status(app_id) == "PENDING"


def test_ghep_09_huy_don_thi_dong_bai(client):
    headers, booking_id, post_id = poster(client, "ghep09", 16)
    app_id = apply(client, auth(client, CUSTOMER_B), post_id).json()["data"]["id"]
    res = client.post(f"{API}/bookings/{booking_id}/cancel", headers=headers, json={"cancel_reason": "Bận việc"})
    assert res.status_code == 200
    assert post_id in [p["id"] for p in posts(client, "CANCELLED")]
    assert application_status(app_id) == "REJECTED"


# Các ca đồng thời cần khóa dòng thật nên chỉ có ở đây (MariaDB).

def test_ghep_01_tao_bai_dong_thoi_chi_mot_bai_mo(client):
    headers, booking_id = deposited_booking(client, "ghep01dt", 9, CONCURRENCY_DAY)

    responses = run_while_locked("bookings", booking_id, [lambda: create_post(client, headers, booking_id)] * 4)

    assert outcomes(responses) == [(201, "")] + [(409, "TEAM_POST_ALREADY_EXISTS")] * 3
    assert scalar("SELECT COUNT(*) FROM team_posts WHERE booking_id = :b", b=booking_id) == 1


def test_ghep_06_ung_tuyen_trung_dong_thoi(client):
    _, _, post_id = poster(client, "ghep06dt", 10, play_date=CONCURRENCY_DAY)
    [applicant] = applicants(client, "ghep06dtb", 1)

    responses = run_while_locked("team_posts", post_id, [lambda: apply(client, applicant, post_id)] * 4)

    assert outcomes(responses) == [(201, "")] + [(409, "APPLICATION_ALREADY_EXISTS")] * 3
    assert scalar("SELECT COUNT(*) FROM team_post_applications WHERE post_id = :p", p=post_id) == 1


def test_ghep_07_duyet_dong_thoi_khong_vuot_so_nguoi(client):
    # Cần ít nhất 2 người: nếu đếm trên dữ liệu cũ thì mỗi lượt chỉ thấy đơn của mình và bài không đóng.
    headers, _, post_id = poster(client, "ghep07dt", 11, players_needed=2, play_date=CONCURRENCY_DAY)
    app_ids = [apply(client, h, post_id).json()["data"]["id"] for h in applicants(client, "ghep07dtb", 4)]

    def accept(app_id):
        return client.patch(
            f"{API}/team-posts/{post_id}/applications/{app_id}", headers=headers, json={"status": "ACCEPTED"},
        )

    responses = run_while_locked("team_posts", post_id, [lambda app_id=app_id: accept(app_id) for app_id in app_ids])

    assert outcomes(responses) == [(200, "")] * 2 + [(400, "TEAM_POST_CLOSED")] * 2
    assert sorted(application_status(app_id) for app_id in app_ids) == ["ACCEPTED", "ACCEPTED", "REJECTED", "REJECTED"]
    assert scalar("SELECT status FROM team_posts WHERE id = :p", p=post_id) == "CLOSED"


@pytest.mark.parametrize(("first", "hour"), [("apply", 12), ("cancel", 13)])
def test_ghep_09_huy_don_trong_luc_ung_tuyen(client, first, hour):
    """CSDL tự quyết thứ tự cấp khóa: dù ứng tuyển chạy trước hay sau lệnh hủy, không được còn đơn PENDING."""
    prefix = f"ghep09dt{first}"
    headers, booking_id, post_id = poster(client, prefix, hour, play_date=CONCURRENCY_DAY)
    applies = [lambda h=h: apply(client, h, post_id) for h in applicants(client, f"{prefix}b", 4)]

    def cancel():
        return client.post(f"{API}/bookings/{booking_id}/cancel", headers=headers, json={"cancel_reason": "Bận việc"})

    groups = [applies, [cancel]] if first == "apply" else [[cancel], applies]
    responses = run_while_locked("team_posts", post_id, *groups)
    cancelled = responses.pop(len(applies) if first == "apply" else 0)

    assert cancelled.status_code == 200, cancelled.text
    assert set(outcomes(responses)) <= {(201, ""), (400, "TEAM_POST_CLOSED")}
    assert booking_status(booking_id) == "CANCELLED"
    assert scalar("SELECT status FROM team_posts WHERE id = :p", p=post_id) == "CANCELLED"
    accepted_requests = sum(res.status_code == 201 for res in responses)
    assert scalar("SELECT COUNT(*) FROM team_post_applications WHERE post_id = :p", p=post_id) == accepted_requests
    assert scalar(
        "SELECT COUNT(*) FROM team_post_applications WHERE post_id = :p AND status <> 'REJECTED'", p=post_id,
    ) == 0
