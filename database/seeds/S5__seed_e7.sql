-- S5__seed_e7.sql
-- Dữ liệu mẫu E7: đánh giá và ảnh mẫu.
-- Chạy sau S4. CHỈ chạy ở máy cá nhân và DB test của CI, KHÔNG chạy lên DB server (có TRUNCATE).
-- Đơn 4 (S4, COMPLETED) có đánh giá 5 sao. Đơn 6 (COMPLETED) chưa đánh giá, dùng cho T6.
-- Chạy lại nhiều lần không bị trùng: TRUNCATE reviews và bảng ảnh, xóa riêng đơn 6 rồi nạp lại.
-- Ảnh dùng URL công khai, không dùng khóa R2.

SET FOREIGN_KEY_CHECKS = 0;
SET time_zone = '+00:00';
SET @today_vn = DATE(NOW() + INTERVAL 7 HOUR);

TRUNCATE TABLE reviews;
TRUNCATE TABLE court_photos;
TRUNCATE TABLE facility_photos;

DELETE FROM wallet_transactions WHERE related_booking_id = 6;
DELETE FROM booking_slots WHERE booking_id = 6;
DELETE FROM bookings WHERE id = 6;

-- Đơn 6: khách C, Sân Cầu Lông 2, 5 ngày trước, COMPLETED
-- Không dùng khách A, B: test kịch bản (backend/tests_scenarios) giữ cố định số dư ví A 500.000, B 200.000
INSERT INTO bookings
    (id, booking_code, user_id, court_id, play_date, start_at, status,
     subtotal, service_total, total_amount, deposit_amount, deposit_percent)
VALUES
(6, CONCAT('SB', DATE_FORMAT(@today_vn, '%y%m'), '-6'), 7, 2,
 @today_vn - INTERVAL 5 DAY, TIMESTAMP(@today_vn - INTERVAL 5 DAY, '10:00:00'),
 'COMPLETED', 200000, 0, 200000, 100000, 50);

INSERT INTO booking_slots
    (booking_id, court_id, play_date, time_slot_id, base_price, final_price, multiplier) VALUES
(6, 2, @today_vn - INTERVAL 5 DAY, 5, 100000, 100000, 1.00),
(6, 2, @today_vn - INTERVAL 5 DAY, 6, 100000, 100000, 1.00);

INSERT INTO wallet_transactions
    (from_wallet_id, to_wallet_id, type, amount, balance_after, related_booking_id, created_by)
VALUES
(7, 1, 'DEPOSIT', 100000, 100000, 6, NULL),  -- C còn 100.000
(1, 3, 'SETTLE',  100000, 220000, 6, NULL);  -- chủ sân 1 còn 220.000

-- Tính lại số dư từ sổ cái (VI-05), giống S4
UPDATE wallets w SET balance =
    COALESCE((SELECT SUM(t.amount) FROM wallet_transactions t WHERE t.to_wallet_id = w.id), 0)
  - COALESCE((SELECT SUM(t.amount) FROM wallet_transactions t WHERE t.from_wallet_id = w.id), 0)
WHERE w.id > 0;

-- Đánh giá đơn 4
INSERT INTO reviews (booking_id, rating, comment) VALUES
(4, 5, 'Sân sạch, đèn sáng, chủ sân hỗ trợ nhiệt tình');

-- Ảnh mẫu (URL công khai)
INSERT INTO facility_photos (facility_id, url, is_primary, sort_order) VALUES
(1, 'https://picsum.photos/seed/scb-facility-1a/800/600', true,  0),
(1, 'https://picsum.photos/seed/scb-facility-1b/800/600', false, 1);

INSERT INTO court_photos (court_id, url, is_primary, sort_order) VALUES
(1, 'https://picsum.photos/seed/scb-court-1/800/600', true, 0),
(2, 'https://picsum.photos/seed/scb-court-2/800/600', true, 0);

SET FOREIGN_KEY_CHECKS = 1;
