-- V6__review_indexes.sql
-- Index cho GET /facilities/{id}/reviews: lọc theo cơ sở (qua bookings, courts), sắp xếp created_at mới nhất trước.
-- reviews đã có từ V1 (UNIQUE booking_id, CHECK rating 1–5), created_at thêm ở V2 mục B7.
-- Chỉ index (created_at): InnoDB tự gắn PK id vào cuối, nên phục vụ trọn ORDER BY created_at DESC, id DESC.
SET sql_mode = 'STRICT_TRANS_TABLES,NO_ENGINE_SUBSTITUTION';

ALTER TABLE reviews
    ADD INDEX IF NOT EXISTS idx_reviews_created_at (created_at);
