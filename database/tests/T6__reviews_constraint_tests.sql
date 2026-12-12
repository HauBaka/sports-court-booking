-- T6: ràng buộc reviews. Chạy sau seed. Dùng đơn 3 và 5 (S5 chỉ đánh giá đơn 4 nên không đụng nhau).
-- hợp lệ
insert into reviews(booking_id, rating, comment) values (3, 5, 'Tốt');
-- kỳ vọng: ok
-- rating = 0
insert into reviews(booking_id, rating, comment) values (5, 0, 'Sai');
-- kỳ vọng: error [4025] CONSTRAINT `chk_reviews_rating` failed
-- rating = 6
insert into reviews(booking_id, rating, comment) values (5, 6, 'Sai');
-- kỳ vọng: error [4025] CONSTRAINT `chk_reviews_rating` failed
-- đánh giá thứ 2 cho cùng đơn 3
insert into reviews(booking_id, rating, comment) values (3, 4, 'Lần hai');
-- kỳ vọng: error [1062] Duplicate entry '3' for key 'uq_reviews_booking'
-- dọn dữ liệu test
delete from reviews where booking_id = 3;