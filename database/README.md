# Database

Thư mục chứa migration và dữ liệu mẫu cho hệ thống Sports Court Booking.

## Yêu cầu

- MySQL 8.0.16+ hoặc MariaDB 10.5+ (cần hỗ trợ CHECK constraint và Generated column)
- Công cụ kết nối: `mysql` CLI, DataGrip, DBeaver hoặc tương đương
- Engine InnoDB, `STRICT_TRANS_TABLES` bật

## Cấu trúc

```
database/
├── migrations/
│   ├── V1__create_all_tables.sql   # Tạo toàn bộ bảng, ràng buộc và trigger
│   ├── V2 ... V4                   # Bổ sung cột, bảng email_otps, UNIQUE (email, purpose)
│   ├── V5__team_posts_indexes.sql  # Ghép đội: thêm created_at cho đơn ứng tuyển, index (status, created_at)
│   ├── V6__review_indexes.sql      # Đánh giá: index (created_at) cho danh sách đánh giá của cơ sở
│   ├── V7__create_login_attempts.sql # Bộ đếm đăng nhập sai theo email
│   └── V8__create_revoked_tokens.sql # Thu hồi JWT: bảng revoked_tokens, cột users.token_version
├── seeds/
│   ├── S1__sample_data.sql         # Dữ liệu cũ (bị S2 xóa và nạp lại)
│   ├── S2__seed_e2.sql             # Người dùng, ví, cơ sở, sân, giá
│   ├── S3__seed_e3.sql             # OTP, ví khách, đơn DEPOSITED ngày mai
│   ├── S4__seed_e4.sql             # Đơn đủ trạng thái, hoàn cọc, kết toán, bài ghép đội
│   └── S5__seed_e7.sql             # Đánh giá mẫu, đơn 6 COMPLETED chưa đánh giá, ảnh mẫu
└── tests/
    ├── T1 ... T4                   # Kiểm thử ràng buộc (chạy sau seed)
    ├── T5__team_posts_constraint_tests.sql  # CHECK players_needed, status của ghép đội
    └── T6__reviews_constraint_tests.sql     # CHECK rating 1–5, mỗi đơn 1 đánh giá
```

## Cách chạy

### 1. Chạy migration (tạo bảng)

```bash
for migration in database/migrations/V*.sql; do
  mysql -h <host> -P <port> -u <user> -p'<password>' <database> < "$migration" || break
done
```

### 2. Chạy seed (dữ liệu mẫu — chỉ dùng cho dev/test)

```bash
mysql -h <host> -P <port> -u <user> -p'<password>' <database> \
  < database/seeds/S1__sample_data.sql
```

> Script seed tự TRUNCATE toàn bộ bảng trước khi chèn, có thể chạy lại nhiều lần.

### 3. Thông tin tài khoản seed (sau khi chạy S2 đến S5)

| Email | Vai trò | Mật khẩu | Số dư ví |
|---|---|---|---|
| `system@internal.scb` | Hệ thống (giữ cọc) | `TestPass123@` | 300.000đ |
| `admin@scb.vn` | Admin | `TestPass123@` | 0đ |
| `owner1@scb.vn` | Owner (Cơ sở 1) | `TestPass123@` | 220.000đ |
| `owner2@scb.vn` | Owner (Cơ sở 2) | `TestPass123@` | 0đ |
| `customer.a@scb.vn` | Customer | `TestPass123@` | 500.000đ |
| `customer.b@scb.vn` | Customer | `TestPass123@` | 200.000đ |
| `customer.c@scb.vn` | Customer | `TestPass123@` | 100.000đ |
| `customer.d@scb.vn` | Customer | `TestPass123@` | 280.000đ |

Đơn mẫu: 1 đơn `DEPOSITED` của `customer.b@scb.vn`, Sân Cầu Lông 1, ngày mai (theo giờ VN) 08:00 đến 10:00, tổng 200.000đ, cọc 100.000đ.

> - Đơn mẫu và OTP còn hạn tính theo ngày giờ lúc nạp seed. Nạp lại S3 trước mỗi lần test để có dữ liệu đúng ngày.
> - Thứ tự chạy: migrations (V1 đến V8), rồi S2, S3, S4, S5. S3, S4 và S5 dựa vào user, ví, sân và khung giờ của S2. S5 dựa vào đơn 4 của S4. S1 là dữ liệu cũ, bị S2 xóa và nạp lại.

Với CSDL đã chạy đến V6, áp dụng `V7__create_login_attempts.sql` trước khi cập nhật backend. Với CSDL đã chạy đến V7, áp dụng `V8__create_revoked_tokens.sql` trước khi cập nhật backend. Sau khi triển khai, token cấp trước đó (không có `jti`) bị từ chối nên mọi người dùng phải đăng nhập lại một lần.

### 4. Dữ liệu mẫu E4 (S4)

Đơn dùng Sân Cầu Lông 2 (khung 10:00 đến 12:00), mỗi đơn tổng 200.000đ, cọc 50% là 100.000đ. Riêng đơn 1 là đơn của S3.

| Đơn | Khách | Ngày chơi | Trạng thái | Giao dịch ví |
|---|---|---|---|---|
| 1 | B | Ngày mai (Sân 1, 08:00 đến 10:00) | `DEPOSITED` | `DEPOSIT` 100.000đ |
| 2 | C | Ngày kia | `DEPOSITED` | `DEPOSIT` 100.000đ |
| 3 | C | Hôm qua | `DEPOSITED`, chờ kết toán | `DEPOSIT` 100.000đ |
| 4 | D | 3 ngày trước | `COMPLETED` | `DEPOSIT`, `SETTLE` 100.000đ (hệ thống sang chủ sân 1) |
| 5 | D | 3 ngày sau | `CANCELLED` | `DEPOSIT` 100.000đ, `REFUND` 80.000đ, `FORFEIT` 20.000đ (QĐ5: hoàn 80%, refund + forfeit = cọc) |

Bài ghép đội: 1 bài `OPEN` của khách C gắn đơn 2, cần 2 người, có 1 đơn ứng tuyển `PENDING` của khách D.

> - Số dư mỗi ví bằng tổng giao dịch của ví đó (VI-05). Tổng số dư các ví là 1.600.000đ, bằng tổng các lần `TOPUP`.
> - S4 không có đơn ở các mốc T-30h, T-18h, T-6h vì mốc trôi theo giờ. Test hủy tự tạo đơn qua API.
> - S4 dựng lại các bảng đơn, khung giờ, giao dịch và ghép đội, kể cả đơn 1 của S3. Chạy lại nhiều lần không bị trùng dữ liệu.

### 5. Dữ liệu mẫu E7 (S5)

Chỉ đơn `COMPLETED` mới được đánh giá. S5 thêm đơn 6 (cùng cách tính tiền như S4) và đánh giá cho đơn 4.

| Đơn | Khách | Ngày chơi | Trạng thái | Giao dịch ví | Đánh giá |
|---|---|---|---|---|---|
| 4 | D | 3 ngày trước | `COMPLETED` | (của S4) | 5 sao, "Sân sạch, đèn sáng, chủ sân hỗ trợ nhiệt tình" |
| 6 | C | 5 ngày trước (Sân 2, 10:00 đến 12:00) | `COMPLETED` | `DEPOSIT`, `SETTLE` 100.000đ (hệ thống sang chủ sân 1) | Chưa đánh giá (T6 dùng đơn này) |

Ảnh mẫu (URL công khai, không dùng khóa R2):

| Bảng | Gắn với | Số ảnh |
|---|---|---|
| `facility_photos` (ảnh cụm sân) | Cơ sở 1 | 2 (1 ảnh chính) |
| `court_photos` (ảnh sân con) | Sân Cầu Lông 1, Sân Cầu Lông 2 | Mỗi sân 1 ảnh chính |

> - Tổng số dư các ví vẫn là 1.600.000đ.
> - Đơn 6 dùng khách C, không dùng A, B, vì test kịch bản (`backend/tests_scenarios`) giữ cố định số dư ví A 500.000đ, B 200.000đ.
> - S5 TRUNCATE `reviews`, `court_photos`, `facility_photos` rồi nạp lại. Đơn 6 chỉ được chèn khi chưa có (không xóa, vì trigger của V1 chặn `DELETE` trên `bookings`, `booking_slots`, `wallet_transactions`), nên chạy lại S5 nhiều lần không lỗi, không trùng.
> - Đơn 6 giữ ngày chơi của lần nạp đầu. Muốn ngày tính lại theo hôm nay thì chạy lại S4 rồi S5.
> - Chạy lại S4 thì phải chạy lại S5, vì S4 xóa đơn 6 và giao dịch của nó.

## Lưu ý

- **Không chạy seed trên production.** Seed chỉ dành cho môi trường dev/test.
- **S3, S4 và S5 có `TRUNCATE`** (xóa sạch bảng đơn, khung giờ, giao dịch, đánh giá, ảnh). Chỉ chạy ở máy cá nhân và DB test của CI, không chạy lên DB server.
- Migration dùng `DELIMITER //` — phải chạy qua `mysql` CLI hoặc tool hỗ trợ (DataGrip, DBeaver). Không chạy qua SQLAlchemy/pymysql trực tiếp.
- Thông tin kết nối DB lấy từ biến môi trường trong `backend/.env` (xem `backend/.env.example`).
