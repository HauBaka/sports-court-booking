# Postman

Bản Postman free không dùng chung workspace được, nên collection và environment lưu dạng JSON trong `docs/postman-export/` và đồng bộ qua Git. Mỗi người tự import trên máy mình.

## 1. Truy cập

- Pull repo mới nhất.
- Import 3 file trong `docs/postman-export/`: `Sports Court Booking API.postman_collection.json`, `local.postman_environment.json`, `dev.postman_environment.json`. Chọn environment `local` hoặc `dev`.
- Không tạo hay tham gia workspace chung.
- Import lại các file JSON mỗi khi có người sửa collection.

## 1.1. Cập nhật file JSON

File JSON trong `docs/postman-export/` là nguồn chính. Sửa request trong Postman, export collection (Collection v2.1) hoặc environment rồi ghi đè file cũ cùng tên, commit cùng PR. Trước khi export, xóa Current value của các biến bí mật để không lộ mật khẩu hay token.

## 2. Environment

| Environment | Dùng cho | `base_url` |
| --- | --- | --- |
| `local` | Máy cá nhân | `http://localhost:8000/api/v1` |
| `dev` | Môi trường thử | Điền URL của môi trường thử |

Biến `otp_code`: `local` đặt sẵn `123456` (console, không production nên mã luôn thế). `dev` chạy production nên mã ngẫu nhiên: gọi 1.5, đọc mã trong email rồi điền vào `otp_code` trước khi gọi 1.1 hoặc 1.6.

Các biến `user_email`, `user_password`, `access_token`, `server_token` để trống trong Git. Mỗi người tự điền ở máy mình (dùng Current value, không dùng Initial value). Không commit mật khẩu hay token thật.

`access_token` tự được lưu sau khi chạy request 1.2 Đăng nhập. Các biến `facility_id`, `court_id`, `booking_id`... điền theo dữ liệu đang test.

## 3. Quy ước đặt tên

- Folder theo Epic: `Epic <số> - <Tên>`, khớp `docs/api-endpoints.md`.
- Request: `<số epic>.<số mục> <Tên mục>`, ví dụ `3.4 Thanh toán tiền cọc 30% qua ví nội bộ`.
- Địa chỉ luôn bắt đầu bằng `{{base_url}}`, không ghi cứng host.
- Request thêm mới đặt đúng folder Epic, đánh số tiếp theo `docs/api-endpoints.md`.
- Request `Health check` (`GET {{base_url}}/health`) nằm ở cấp gốc collection, không thuộc Epic nào. Dùng để xem server còn chạy.
- Folder `Server Control` là công cụ khởi động lại server, không thuộc Epic nào. Request gọi API của panel hosting (không phải API của Backend), xác thực bằng Bearer `{{server_token}}` là API key tài khoản panel (xem `docs/deploy.md` mục 4), không dùng `access_token`.

## 4. Request theo kịch bản

Request kịch bản đặt tên `<tên request> - <mã kịch bản>`, ví dụ `1.1 Đăng ký tài khoản mới - AUTH-03`, nằm trong folder `Test` của từng Epic (ví dụ `Epic 1 - Auth/Test`), tách khỏi request gốc. Postman chỉ để thử tay và các ca đặc biệt; kịch bản chạy tự động ở CI. Test script trong request dùng đúng mã kịch bản của `docs/test-scenarios.md`.

- Chạy trên CSDL vừa nạp seed, chỉ cần điền `user_password` (mật khẩu tài khoản seed, xem `database/README.md`). Request trong folder `Test` tự đăng nhập đúng tài khoản và tự đặt `facility_id`, `court_id` ở pre-request, không cần chạy 1.2 trước. Chạy cả folder `Test` một lượt được.
- Khi chạy cả collection bằng Runner, bỏ chọn folder `Server Control` để không khởi động lại server.
- AUTH-01 đăng ký `new.user@scb.vn`, chạy lại phải nạp lại seed.
- SAN-07 tự tạo đơn "Đã đặt cọc" của sân 1 khung 22:00 đến 23:00 ngày mai (Khách B) ở pre-request. Dùng Khách B để không đổi ví Khách A mà DAT-01 kiểm.
- SAN-09 tạm ngưng một sân thử có đơn `PENDING_DEPOSIT` và kiểm tra giờ hủy trên chi tiết đơn. Đăng nhập bằng chủ sân, rồi điền `san_09_court_id` và `san_09_booking_id` của dữ liệu test trước khi chạy request. Runner bỏ qua ca này khi thiếu ID hoặc `access_token`.
- Request `2.6 Xem sân tạm ngưng của chủ cơ sở - SCB-361` kiểm tra chủ sân thấy sân tạm ngưng ở cả ba API đọc và khách vãng lai nhận `404 COURT_NOT_FOUND` khi xem chi tiết sân đó. Đăng nhập bằng chủ cơ sở, điền `scb_361_court_id` bằng ID sân đã tạm ngưng thuộc cơ sở đang hoạt động. Runner bỏ qua request khi thiếu ID hoặc `access_token`.
- SAN-01 đến 03 kiểm hàm hệ số bằng unit test, không có request Postman.
- DAT-09 dùng một đơn nhiều khung đã `COMPLETED` trên môi trường test. Đặt và cọc hai khung liên tiếp, rồi gọi 4.3 sau khi đơn đến giờ bắt đầu hoặc lùi `start_at` của đơn trên CSDL test để mô phỏng thời điểm đó. Điền `dat_09_date` (ngày chơi theo giờ Việt Nam), `dat_09_court_id` và `dat_09_slot_id` (ID một khung chưa kết thúc) trước khi chạy request `3.1 Xem khung giờ của đơn đã kết toán - DAT-09`. Runner bỏ qua request khi chưa điền `dat_09_date`.
- Từ Sprint 3 đăng ký cần OTP. Request đăng ký tự gọi `POST /auth/otp` ở pre-request rồi gửi `{{otp_code}}`. Ở `local` mã luôn là `123456`, điền `otp_code` = `123456`. Ở `dev` mã gửi qua email thật, mở mail rồi điền `otp_code` trước khi chạy request.
- Các ca ở mục 4.1, 6 của `docs/test-scenarios.md` cần seed E3 (`S3__seed_e3.sql`). Request tự đăng nhập đúng tài khoản ở pre-request (dùng `user_password`), không cần chạy 1.2 trước. Ngày chơi tự tính: `date_t` là thứ Ba kế tiếp, `date_tomorrow` là ngày mai.
- AUTH-16 đăng nhập Khách A bằng token riêng, đăng xuất rồi gọi `GET /auth/me` bằng token đó, kỳ vọng 401 `AUTH_TOKEN_INVALID`. AUTH-17 chỉ có ở pytest.
- AUTH-13 đổi mật khẩu Khách A rồi tự xin OTP mới để trả lại mật khẩu cũ (chờ hết cooldown 60 giây nếu cần). Ca này dùng mã OTP seed `123456` nên chỉ chạy ở `local`, ở `dev` tự bỏ qua để không đổi mật khẩu tài khoản thật.
- Request `- SCB-339` kiểm lỗi tổng tiền lẻ và id trùng. Request tạo đơn có dịch vụ giá lẻ đăng nhập `owner1@scb.vn` ở pre-request, tạo dịch vụ "Nước giá lẻ SCB-339" 15.005đ cho cơ sở 1 nếu chưa có, rồi Khách A đặt sân 1 khung 10:00 ngày `date_t` và kiểm tổng 115.005đ, cọc 34.501đ. Test script hủy đơn vừa tạo để chạy lại được.
- Mục 8 (ADM, REV, UP): ghi vào dữ liệu dùng chung (cấp tiền, review, ảnh) và khách mới tự đăng ký ở pre-request, nên chỉ chạy ở `local` (`otp_code` = `123456`), ở `dev` tự bỏ qua. REV-01 dùng đơn seed 6 của Khách C (S5), chạy lại phải nạp lại seed. Request upload gửi tệp trong `docs/postman-export/files/`: đặt Working directory của Postman (Settings > General) là `docs/postman-export`. Nhóm UP cần backend có cấu hình R2.
- GIA-11 cập nhật một khung đang hoạt động của sân thử thành 140.000đ, kiểm tra giá trên lưới rồi khôi phục giá ban đầu. Đăng nhập bằng chủ sân và điền `gia_11_court_id`, `gia_11_slot_id` của dữ liệu test. Runner bỏ qua ca này khi thiếu ID hoặc `access_token`. Pytest kiểm tra thêm giá đã chốt của đơn cũ và giá áp dụng cho đơn mới.
- Chỉ có ở pytest, không có request Postman: AUTH-10 phần đếm 4 lần sai, GIA-09, DAT-02, COC-02, COC-03, COC-04, COC-08 (cần sửa DB hoặc tạo khách mới có ví), REV-03, REV-04, REV-05, REV-06 (cần giả lập giờ để kết toán), UP-04, UP-05 (tệp 5 MB, nhiều lần tải).
