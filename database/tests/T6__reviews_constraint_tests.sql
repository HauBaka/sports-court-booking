-- T6: ràng buộc reviews. Chạy sau S5. Dùng đơn 6 (COMPLETED, chưa đánh giá). Đơn 4 đã có đánh giá ở S5.
-- rating = 0
insert into reviews(booking_id, rating, comment) values (6, 0, 'Sai');
-- kỳ vọng: error [4025] CONSTRAINT `chk_reviews_rating` failed
-- rating = 6
insert into reviews(booking_id, rating, comment) values (6, 6, 'Sai');
-- kỳ vọng: error [4025] CONSTRAINT `chk_reviews_rating` failed
-- hợp lệ
insert into reviews(booking_id, rating, comment) values (6, 5, 'Tốt');
-- kỳ vọng: ok
-- đánh giá thứ 2 cho cùng đơn 6
insert into reviews(booking_id, rating, comment) values (6, 4, 'Lần hai');
-- kỳ vọng: error [1062] Duplicate entry '6' for key 'uq_reviews_booking'
-- dọn dữ liệu test
delete from reviews where booking_id = 6;
