### ĐẠI HỌC KHOA HỌC TỰ NHIÊN TP HCM

### KHOA CÔNG NGHỆ THÔNG TIN

### BỘ MÔN CÔNG NGHỆ PHẦN MỀM

**NHẬP MÔN CÔNG NGHỆ PHẦN MỀM**

## Tài liệu kiểm thử (Test Report)

**Đề tài:** Hệ thống Quản lý và Đặt sân Thể thao

**Nhóm:** 6

**MỤC LỤC**

- [1 Bảng đánh giá thành viên](#1-bảng-đánh-giá-thành-viên)
- [2 Test case](#2-test-case)
  - [2.1 Danh sách các test case](#21-danh-sách-các-test-case)
  - [2.2 Đặc tả các test case](#22-đặc-tả-các-test-case)
- [3 Kế hoạch kiểm thử](#3-kế-hoạch-kiểm-thử)
  - [3.1 Phạm vi](#31-phạm-vi)
  - [3.2 Cấp kiểm thử và công cụ](#32-cấp-kiểm-thử-và-công-cụ)
  - [3.3 Kỹ thuật thiết kế test case](#33-kỹ-thuật-thiết-kế-test-case)
  - [3.4 Môi trường và dữ liệu](#34-môi-trường-và-dữ-liệu)
  - [3.5 Quy trình, lịch và tiêu chí đạt](#35-quy-trình-lịch-và-tiêu-chí-đạt)

# 1 Bảng đánh giá thành viên

| **MSSV** | **Họ Tên** | **% đóng góp (tối đa 100%)** |
| --- | --- | --- |
| 24120307 | Vòng Sau Hậu | 100% |
| 24120264 | Nguyễn Huỳnh Gia Bảo | 100% |
| 24120230 | Dương Danh Toàn | 100% |
| 24120278 | Võ Văn Khánh Đăng | 100% |
| 24120236 | Bùi Đặng Khả Tuân | 100% |

# 2 Test case

#### 2.1 Danh sách các test case

**Nhóm A. Xác thực và phân quyền**

| STT | Tên test case | Đối tượng test | Ý nghĩa |
| --- | --- | --- | --- |
| 1 | AUTH-01. Đăng ký tài khoản có OTP | `POST /auth/otp`, `POST /auth/register` | Tạo user role customer và ví 0đ, phản hồi không chứa mật khẩu |
| 2 | AUTH-02. Đăng ký trùng email | `POST /auth/otp`, `POST /auth/register` | 409 `AUTH_EMAIL_EXISTS`, không gửi OTP, không tạo user |
| 3 | AUTH-03. Đăng ký trùng số điện thoại | `POST /auth/otp`, `POST /auth/register` | 409 `AUTH_PHONE_EXISTS`, không tạo user |
| 4 | AUTH-04. Đăng nhập sai mật khẩu | `POST /auth/login` | 401 `AUTH_INVALID_CREDENTIALS`, không cấp token |
| 5 | AUTH-05. Gọi API khi thiếu token | `GET /auth/me` | 401 `AUTH_UNAUTHORIZED` |
| 6 | AUTH-06. Khách gọi API của chủ sân | `POST /facilities` | 403 `AUTH_FORBIDDEN`, không tạo cơ sở |
| 7 | AUTH-07. Đăng ký đúng OTP | `POST /auth/otp`, `POST /auth/register` | 201, OTP chuyển sang đã dùng |
| 8 | AUTH-08. Sai OTP | `POST /auth/otp`, `POST /auth/register` | `AUTH_OTP_INVALID`, số lần sai tăng 1 |
| 9 | AUTH-09. OTP hết hạn | `POST /auth/otp`, `POST /auth/register` | `AUTH_OTP_EXPIRED`, không tạo user |
| 10 | AUTH-10. Sai OTP 5 lần | `POST /auth/otp`, `POST /auth/register` | Lần 5 bị khóa `AUTH_OTP_TOO_MANY_ATTEMPTS`, mã đúng sau đó cũng bị từ chối |
| 11 | AUTH-11. OTP đã dùng | `POST /auth/otp`, `POST /auth/register` | Bị từ chối, không tạo user |
| 12 | AUTH-12. Gửi lại OTP trong 60 giây | `POST /auth/otp`, `POST /auth/register` | `AUTH_OTP_TOO_SOON`, không gửi mail mới |
| 13 | AUTH-13. Đặt lại mật khẩu bằng OTP | `POST /auth/password/reset` | Mật khẩu cũ bị từ chối, mật khẩu mới đăng nhập được |
| 14 | AUTH-14. Quên mật khẩu với email không tồn tại | `POST /auth/otp` | Trả cùng thông báo như email có thật, không gửi mail |

**Nhóm B. Sân và bảng giá**

| STT | Tên test case | Đối tượng test | Ý nghĩa |
| --- | --- | --- | --- |
| 15 | SAN-01. Hệ số giờ cao điểm | Hàm `resolve_multiplier` | Hệ số 1,30, giá khung 130.000đ |
| 16 | SAN-02. Nhiều quy tắc cùng khớp | Hàm `resolve_multiplier` | Lấy hệ số lớn nhất 1,40, không cộng dồn |
| 17 | SAN-03. Ngoài mọi quy tắc | Hàm `resolve_multiplier` | Hệ số 1,00, giá cơ sở |
| 18 | SAN-04. Hệ số dưới biên 1,10 | `POST /facilities/{id}/pricing-rules` | 422 `VALIDATION_ERROR`, bảng giá không đổi |
| 19 | SAN-05. Hệ số trên biên 1,60 | `POST /facilities/{id}/pricing-rules` | 422 `VALIDATION_ERROR`, bảng giá không đổi |
| 20 | SAN-06. Sửa sân của chủ khác | `PATCH /courts/{id}` | 403 `AUTH_FORBIDDEN`, sân không đổi |
| 21 | SAN-07. Đổi giờ sân khi còn lịch đã cọc | `PATCH /courts/{id}` | 400 `CANNOT_UPDATE_COURT_SCHEDULE_ACTIVE_BOOKINGS` |
| 22 | SAN-08. Đổi giờ sân khi không có lịch | `PATCH /courts/{id}` | 200, khung giờ ngoài giờ mới bị tắt |
| 23 | GIA-01. Giờ thường | Hàm `calculate_booking_price` | Dùng giá cơ sở của sân, hệ số 1.00 |
| 24 | GIA-02. Giờ cao điểm | Hàm `calculate_booking_price` | Nhân hệ số cao điểm |
| 25 | GIA-03. Cuối tuần, ngày lễ | Hàm `calculate_booking_price` | Nhân hệ số của quy tắc tương ứng |
| 26 | GIA-04. Khung giờ thuộc nhiều quy tắc | Hàm `calculate_booking_price` | Lấy hệ số cao nhất, không cộng dồn |
| 27 | GIA-05. Đơn nhiều khung giờ | Hàm `calculate_booking_price` | Hệ số tính riêng từng khung, tổng tiền bằng tổng các khung |
| 28 | GIA-06. Khung giờ sát ranh giới cao điểm | Hàm `calculate_booking_price` | Khung bắt đầu đúng giờ mở cao điểm tính cao điểm, khung bắt đầu đúng giờ kết thúc thì không |
| 29 | GIA-07. Hệ số ở biên cho phép và ngoài biên | Bảng `pricing_rules` | Biên dưới, biên trên được chấp nhận. Ngoài biên bị từ chối |
| 30 | GIA-08. Quy tắc giá sai dạng (cuối tuần có giờ, ngày lễ thiếu ngày) | Bảng `pricing_rules` | Bị từ chối, không lưu |
| 31 | GIA-09. Đổi bảng giá sau khi đã có đơn | `POST /bookings` | Đơn cũ giữ nguyên giá đã chụp, chỉ đơn mới theo giá mới |
| 32 | GIA-10. Client tự gửi số tiền lên | `POST /bookings` | Server bỏ qua, tự tính lại |

**Nhóm C. Đặt sân và giữ chỗ**

| STT | Tên test case | Đối tượng test | Ý nghĩa |
| --- | --- | --- | --- |
| 33 | DAT-01. Tạo đơn hợp lệ | `POST /bookings` | Trạng thái "Chờ đặt cọc", giữ khung giờ, chưa trừ tiền ví |
| 34 | DAT-02. Quá hạn giữ chỗ mà chưa cọc | `POST /admin/bookings/expire-holds` | Đơn tự hủy, khung giờ trống lại, không có giao dịch ví |
| 35 | DAT-03. Giờ chơi sát hơn thời hạn giữ chỗ | Tính `hold_expires_at` | Hạn giữ chỗ không vượt quá giờ chơi |
| 36 | DAT-04. Đặt khung giờ đã qua hoặc đang diễn ra | `POST /bookings` | Bị từ chối |
| 37 | DAT-05. Đặt ngoài giờ hoạt động của sân, hoặc sân tạm dừng | Khóa ngoại `fk_bs_court_slot` | Bị từ chối |
| 38 | DAT-06. Chưa đăng nhập | `POST /bookings` | Bị từ chối 401 |
| 39 | DAT-07. Chủ sân đặt sân của cơ sở khác | `POST /bookings` | Đặt và cọc như khách |
| 40 | DAT-08. Chủ sân đặt sân của cơ sở mình | `POST /bookings` | Bị từ chối |
| 41 | TRUNG-01. Đặt khung giờ đã được cọc | Khóa `uq_no_double_booking` | Bị từ chối 409 |
| 42 | TRUNG-02. Đặt khung giờ người khác đang giữ chỗ còn hạn | Khóa `uq_no_double_booking` | Bị từ chối 409 |
| 43 | TRUNG-03. Đơn nhiều khung giờ, một khung bị trùng | `POST /bookings` | Cả đơn bị từ chối, không giữ khung nào |
| 44 | TRUNG-04. Khung liền kề, khác sân, khác ngày | `POST /bookings` | Không coi là trùng, đặt được |
| 45 | TRUNG-05. Hai người đặt cùng khung cùng lúc | Khóa `uq_no_double_booking` | Chỉ một người thành công |
| 46 | TRUNG-06. Đặt lại khung giờ vừa được hủy | `POST /bookings` | Đặt được |

**Nhóm D. Đặt cọc và ví**

| STT | Tên test case | Đối tượng test | Ý nghĩa |
| --- | --- | --- | --- |
| 47 | COC-01. Cọc đơn hợp lệ | `POST /bookings/{id}/deposit` | Trừ ví khách, cộng ví hệ thống, đơn "Đã đặt cọc" |
| 48 | COC-02. Số dư đúng bằng tiền cọc | `POST /bookings/{id}/deposit` | Thành công, ví về 0 |
| 49 | COC-03. Số dư thiếu dù chỉ 1đ | `POST /bookings/{id}/deposit` | Bị từ chối `WALLET_INSUFFICIENT_BALANCE`, ví và đơn giữ nguyên |
| 50 | COC-04. Cọc đơn đã quá hạn giữ chỗ | `POST /bookings/{id}/deposit` | Bị từ chối, không trừ tiền |
| 51 | COC-05. Gửi trùng hoặc đồng thời yêu cầu cọc cùng đơn | `POST /bookings/{id}/deposit` | Chỉ trừ tiền một lần, một giao dịch cọc |
| 52 | COC-06. Hai đơn cọc đồng thời, tổng vượt số dư | Hàm `lock_wallets` | Một đơn thành công, một đơn bị từ chối, ví không âm |
| 53 | COC-07. Cọc đơn của người khác | `POST /bookings/{id}/deposit` | Bị từ chối 403 |
| 54 | COC-08. Cọc đơn đã hủy hoặc đã hoàn tất | `POST /bookings/{id}/deposit` | Bị từ chối, không trừ tiền |
| 55 | VI-01. Admin cấp tiền | `POST /admin/wallet-topups` | Số dư tăng, có giao dịch ghi người cấp |
| 56 | VI-02. Số tiền cấp bằng 0, âm hoặc có phần lẻ | `POST /admin/wallet-topups` | Bị từ chối |
| 57 | VI-03. Người không phải Admin cấp tiền | `POST /admin/wallet-topups` | Bị từ chối 403 |
| 58 | VI-04. Xem lịch sử giao dịch | `GET /wallets/me/transactions` | Đủ giao dịch, đúng loại, chỉ thấy ví của mình |
| 59 | VI-05. Sau cọc, hủy, kết toán | Bảng `wallet_transactions` | Tổng số dư các ví không đổi, số dư mỗi ví khớp tổng giao dịch của ví đó |
| 60 | VI-06. Admin tìm người dùng | `GET /admin/users` | Admin thấy đúng 1 kết quả kèm số dư, khách bị 403 |

**Nhóm E. Hủy và kết toán**

| STT | Tên test case | Đối tượng test | Ý nghĩa |
| --- | --- | --- | --- |
| 61 | HUY-01. Hủy từ 24 giờ trở lên | `POST /bookings/{id}/cancel` | Hoàn 80% cọc, phần còn lại cho chủ sân |
| 62 | HUY-02. Hủy từ 12 đến dưới 24 giờ | `POST /bookings/{id}/cancel` | Hoàn 50% cọc |
| 63 | HUY-03. Hủy dưới 12 giờ | `POST /bookings/{id}/cancel` | Không hoàn, chủ sân nhận toàn bộ cọc |
| 64 | HUY-04. Hủy đúng mốc 24 giờ hoặc 12 giờ | Hàm tính tiền hoàn | Tính theo mức cao hơn của mốc đó |
| 65 | HUY-05. Hủy ngay dưới mốc 24 giờ hoặc 12 giờ | Hàm tính tiền hoàn | Tính theo mức thấp hơn |
| 66 | HUY-06. Hủy đơn chưa cọc | `POST /bookings/{id}/cancel` | Đơn hủy, nhả khung giờ, không có giao dịch ví |
| 67 | HUY-07. Hủy từ giờ bắt đầu trở đi | `POST /bookings/{id}/cancel` | Bị từ chối, đơn giữ nguyên |
| 68 | HUY-08. Hủy hai lần hoặc đồng thời | `POST /bookings/{id}/cancel` | Chỉ hoàn một lần |
| 69 | HUY-09. Hủy đơn của người khác | `POST /bookings/{id}/cancel` | Bị từ chối 403 |
| 70 | HUY-10. Hủy đơn đã hoàn tất | `POST /bookings/{id}/cancel` | Bị từ chối |
| 71 | HUY-11. Số tiền xem trước hoàn so với số hoàn thực tế | `GET /bookings/{id}/cancel-preview` | Bằng nhau |
| 72 | HUY-12. Đơn nhiều khung giờ | Hàm tính tiền hoàn | Hoàn tính trên tổng tiền cọc của đơn |
| 73 | HUY-13. Số tiền hoàn có phần lẻ | Hàm tính tiền hoàn | Hoàn cộng phần chuyển cho chủ sân luôn bằng đúng tiền cọc |
| 74 | KT-01. Xác nhận hoàn tất sau giờ chơi | `POST /bookings/{id}/complete` | Cọc chuyển từ ví hệ thống sang ví chủ sân, đơn "Đã thanh toán hoàn tất" |
| 75 | KT-02. Xác nhận trước giờ chơi | `POST /bookings/{id}/complete` | Bị từ chối |
| 76 | KT-03. Đơn chưa cọc hoặc đã hủy | Trigger trạng thái đơn | Không kết toán được |
| 77 | KT-04. Xác nhận hai lần hoặc đồng thời | `POST /bookings/{id}/complete` | Chỉ chuyển tiền một lần |
| 78 | KT-05. Người không phải chủ sân của cơ sở xác nhận | `POST /bookings/{id}/complete` | Bị từ chối 403 |

**Nhóm F. Lịch đặt và ghép đội**

| STT | Tên test case | Đối tượng test | Ý nghĩa |
| --- | --- | --- | --- |
| 79 | LICH-01. Khách xem danh sách đơn | `GET /bookings` | Chỉ thấy đơn của mình |
| 80 | LICH-02. Chủ sân xem danh sách đơn | `GET /bookings` | Chỉ thấy đơn của cơ sở mình |
| 81 | LICH-03. Admin xem danh sách đơn | `GET /bookings` | Thấy đơn của mọi người |
| 82 | LICH-04. Lọc theo trạng thái và ngày | `GET /bookings` | Chỉ trả đơn khớp bộ lọc |
| 83 | LICH-05. Xem chi tiết đơn | `GET /bookings/{id}` | Đủ khung giờ, dịch vụ và bảng kê tiền do server tính |
| 84 | LICH-06. Xem chi tiết đơn không thuộc quyền | `GET /bookings/{id}` | Bị từ chối 403 |
| 85 | LICH-07. Chưa đăng nhập | `GET /bookings` | Bị từ chối 401 |
| 86 | GHEP-01. Tạo bài từ đơn đã cọc | `POST /team-posts` | Bài "Đang mở", hiện trong danh sách |
| 87 | GHEP-02. Tạo bài từ đơn chưa cọc | `POST /team-posts` | Bị từ chối |
| 88 | GHEP-03. Tạo bài từ đơn của người khác | `POST /team-posts` | Bị từ chối 403 |
| 89 | GHEP-04. Ứng tuyển | `POST /team-posts/{id}/applications` | Đơn ứng tuyển "Chờ duyệt", chủ bài thấy trong danh sách ứng viên |
| 90 | GHEP-05. Tự ứng tuyển bài của mình | `POST /team-posts/{id}/applications` | Bị từ chối |
| 91 | GHEP-06. Ứng tuyển trùng | `POST /team-posts/{id}/applications` | Bị từ chối 409 |
| 92 | GHEP-07. Duyệt đủ số người cần | `PATCH /team-posts/{id}/applications/{app_id}` | Bài tự đóng, ứng tuyển tiếp bị từ chối |
| 93 | GHEP-08. Người không phải chủ bài duyệt hoặc xem ứng viên | `PATCH /team-posts/{id}/applications/{app_id}` | Bị từ chối 403 |
| 94 | GHEP-09. Hủy đơn đang có bài mở | `POST /bookings/{id}/cancel` | Bài bị hủy, đơn ứng tuyển chờ duyệt bị từ chối |

#### 2.2 Đặc tả các test case

Kết quả thực tế lấy từ lần chạy trên máy cá nhân, CSDL mới nạp seed: ngày 28/11/2026, riêng Test case 8 và 9 ngày 30/11/2026. Ngày T là 01/12/2026, ngày U là 08/12/2026. Giờ trong phản hồi API là UTC, giờ Việt Nam cộng 7. Tài khoản và dữ liệu seed xem mục 3.4.

##### Test case 1 - Đăng ký tài khoản có OTP

| Test case | AUTH-01. Đăng ký tài khoản khách hàng bằng email và OTP |
| --- | --- |
| Related Use case | U001 Đăng ký tài khoản |
| Context | Seed đã nạp, chưa có user `new.user@scb.vn`. Backend chạy `EMAIL_BACKEND=console` nên OTP là `123456` |
| Input Data | Email `new.user@scb.vn`, số điện thoại `0900000010`, mật khẩu hợp lệ, role `customer`, `otp_code` `123456` |
| Expected Output | Bước 1: 200<br>Bước 2: 201, `role` là `customer`, có `wallet_id`, `balance` 0<br>Bước 3: số dư ví 0đ, không có giao dịch ví. Phản hồi không chứa mật khẩu |
| Test steps | 1. `POST /auth/otp` với email trên, `purpose` `REGISTER`<br>2. `POST /auth/register` với dữ liệu trên<br>3. Đăng nhập rồi gọi `GET /auth/me` |
| Actual Output | Bước 1: 200<br>Bước 2: 201, `role` `customer`, `wallet_id` 9, `balance` 0, phản hồi không có trường mật khẩu<br>Bước 3: `wallet.balance` 0, 0 giao dịch ví |
| Result | Passed |

##### Test case 2 - Hệ số giá ngoài biên

| Test case | SAN-04, SAN-05. Lưu quy tắc giá có hệ số ngay ngoài khoảng 1,20 đến 1,50 |
| --- | --- |
| Related Use case | U008 Cấu hình quy tắc giá theo thời điểm |
| Context | Chủ sân cơ sở 1 đã đăng nhập. Bảng giá cơ sở 1 có 3 quy tắc như seed |
| Input Data | Một quy tắc `PEAK_HOUR` 17:00 đến 21:00 với hệ số 1,10 (dưới biên), rồi 1,60 (trên biên) |
| Expected Output | Cả hai lần: 422 `VALIDATION_ERROR`. Không lưu, bảng giá cơ sở 1 vẫn 3 quy tắc như seed |
| Test steps | 1. `POST /facilities/1/pricing-rules` với hệ số 1,10<br>2. `POST /facilities/1/pricing-rules` với hệ số 1,60<br>3. `GET /facilities/1/pricing-rules` |
| Actual Output | Hệ số 1,10: 422 `VALIDATION_ERROR`<br>Hệ số 1,60: 422 `VALIDATION_ERROR`<br>Bước 3: vẫn 3 quy tắc như seed (`PEAK_HOUR` 1,30, hai `WEEKEND` 1,40) |
| Result | Passed |

##### Test case 3 - Nhiều quy tắc giá cùng khớp

| Test case | SAN-02. Khung giờ vừa là giờ cao điểm vừa là cuối tuần |
| --- | --- |
| Related Use case | U013 Xem trước tiền đặt sân |
| Context | Seed đã nạp. Ngày chơi là thứ Bảy, không phải ngày lễ |
| Input Data | Sân 1, khung 18:00 đến 19:00, giá cơ sở 100.000đ. Quy tắc khớp: cao điểm 1,30 và cuối tuần 1,40 |
| Expected Output | Hệ số 1,40 (lấy lớn nhất, không cộng dồn). Giá khung 140.000đ |
| Test steps | 1. Khách A gọi `POST /bookings/calculate-price` cho sân 1, thứ Bảy 05/12/2026, khung 18:00 đến 19:00<br>2. Đọc `slots_breakdown` |
| Actual Output | 200. `applied_rule` "Cuối tuần Thứ Bảy CS1", `multiplier` 1,40, `base_price` 100.000đ, `final_price` 140.000đ. Cọc 42.000đ |
| Result | Passed |

##### Test case 4 - Tạo đơn và giữ chỗ

| Test case | DAT-01. Tạo đơn hợp lệ, giữ chỗ 10 phút, chưa trừ ví |
| --- | --- |
| Related Use case | U014 Đặt sân và giữ chỗ |
| Context | Khách A đã đăng nhập, ví 500.000đ |
| Input Data | Sân 1, ngày T, khung 10:00 đến 11:00 (giờ thường) |
| Expected Output | Bước 1: 201, `PENDING_DEPOSIT`, `total_amount` 100.000đ, cọc 30.000đ, `hold_expires_at` khoảng 10 phút sau lúc gọi<br>Bước 2: khung 10:00 là `HOLDING`<br>Bước 3: ví vẫn 500.000đ, không có giao dịch mới |
| Test steps | 1. `POST /bookings`<br>2. `GET /courts/1/slots?date=` ngày T<br>3. `GET /wallets/me`, `GET /wallets/me/transactions` |
| Actual Output | Bước 1: 201, `PENDING_DEPOSIT`, `total_amount` 100.000đ, cọc 30.000đ. Gọi lúc 15:48:14, `hold_expires_at` 08:58:14Z (15:58:14 giờ Việt Nam), đúng 10 phút<br>Bước 2: `HOLDING`<br>Bước 3: ví 500.000đ, 0 giao dịch mới |
| Result | Passed |

##### Test case 5 - Đặt khung giờ đã được cọc

| Test case | TRUNG-01. Khách thứ hai đặt đúng khung giờ đã có người cọc |
| --- | --- |
| Related Use case | U014 Đặt sân và giữ chỗ |
| Context | Đơn seed id 1 của Khách B đã cọc sân 1, ngày mai, 08:00 đến 10:00. Khách A đã đăng nhập |
| Input Data | Sân 1, ngày mai, khung 08:00 đến 09:00 |
| Expected Output | 409 `SLOT_ALREADY_BOOKED`. Không tạo đơn, ví A vẫn 500.000đ |
| Test steps | 1. Khách A gọi `POST /bookings`<br>2. Khách A gọi `GET /wallets/me` |
| Actual Output | 409 `SLOT_ALREADY_BOOKED`. Số đơn không tăng, ví A 500.000đ |
| Result | Passed |

##### Test case 6 - Đặt cọc 30% bằng ví

| Test case | COC-01. Cọc đơn hợp lệ, tiền chuyển từ ví khách sang ví hệ thống |
| --- | --- |
| Related Use case | U016 Đặt cọc 30% bằng ví |
| Context | Khách A ví 500.000đ, ví hệ thống 300.000đ |
| Input Data | Sân 1, ngày T, khung 18:00 đến 19:00 (cao điểm, hệ số 1,30) |
| Expected Output | Bước 1: `total_amount` 130.000đ, cọc 39.000đ<br>Bước 2: `DEPOSITED`, `deposit_amount_paid` 39.000đ, `remaining_amount_due_at_court` 91.000đ, `wallet_balance_remaining` 461.000đ. Ví hệ thống 339.000đ<br>Bước 3: đúng 1 giao dịch `DEPOSIT` 39.000đ, `balance_after` 461.000đ |
| Test steps | 1. `POST /bookings`<br>2. `POST /bookings/{id}/deposit`<br>3. `GET /wallets/me/transactions` |
| Actual Output | Bước 1: `total_amount` 130.000đ, cọc 39.000đ<br>Bước 2: 200, `DEPOSITED`, `deposit_amount_paid` 39.000đ, `remaining_amount_due_at_court` 91.000đ, `wallet_balance_remaining` 461.000đ. Ví hệ thống 300.000đ lên 339.000đ<br>Bước 3: 1 giao dịch `DEPOSIT` 39.000đ, `balance_after` 461.000đ |
| Result | Passed |

##### Test case 7 - Số dư ở biên tiền cọc

| Test case | COC-02, COC-03. Số dư bằng đúng tiền cọc và thiếu 1đ |
| --- | --- |
| Related Use case | U016 Đặt cọc 30% bằng ví |
| Context | Hai khách mới, Admin cấp lần lượt 39.000đ và 38.999đ |
| Input Data | Sân 2, ngày T, khung 18:00 đến 19:00 (khách thứ nhất) và 19:00 đến 20:00 (khách thứ hai), mỗi đơn cọc 39.000đ |
| Expected Output | Khách có 39.000đ: `DEPOSITED`, ví còn 0đ<br>Khách có 38.999đ: 402 `WALLET_INSUFFICIENT_BALANCE`, đơn vẫn `PENDING_DEPOSIT`, ví vẫn 38.999đ, không có giao dịch `DEPOSIT` |
| Test steps | 1. Admin gọi `POST /admin/wallet-topups` cho từng khách<br>2. Mỗi khách gọi `POST /bookings` rồi `POST /bookings/{id}/deposit` |
| Actual Output | Khách có 39.000đ: 200, `DEPOSITED`, ví 0đ, 1 giao dịch `DEPOSIT`<br>Khách có 38.999đ: 402 `WALLET_INSUFFICIENT_BALANCE`, đơn `PENDING_DEPOSIT`, ví 38.999đ, 0 giao dịch `DEPOSIT` |
| Result | Passed |

##### Test case 8 - Mốc hoàn cọc khi hủy

| Test case | HUY-01, HUY-02, HUY-03. Hủy đơn đã cọc ở ba khoảng thời gian trước giờ chơi |
| --- | --- |
| Related Use case | U017 Hủy đơn và hoàn cọc |
| Context | Ba khách mới, mỗi khách được cấp 100.000đ, mỗi người đặt và cọc một khung cao điểm sân 1 ngày U (cọc 39.000đ) |
| Input Data | Khung 18:00, 19:00, 20:00. Giờ chơi còn hơn 24 giờ (giữ nguyên ngày U); còn 18 giờ; còn 6 giờ (giả lập giờ hiện tại của API, vì ràng buộc `CHECK` không cho sửa `start_at`) |
| Expected Output | Còn hơn 24 giờ: hoàn 80%, 31.200đ vào ví khách, chủ sân nhận 7.800đ, ví khách 92.200đ<br>Còn 18 giờ: hoàn 50%, 19.500đ, chủ sân nhận 19.500đ<br>Còn 6 giờ: không hoàn, không có `REFUND`, chủ sân nhận 39.000đ qua 1 `FORFEIT`, ví khách vẫn 61.000đ<br>Cả ba: đơn `CANCELLED`, khung giờ được nhả |
| Test steps | 1. `POST /bookings` rồi `POST /bookings/{id}/deposit`<br>2. Với ca 18 giờ và 6 giờ: đặt giờ hiện tại của API lùi về trước `start_at` đúng số giờ đó<br>3. `POST /bookings/{id}/cancel`<br>4. `GET /courts/1/slots?date=` ngày U |
| Actual Output | Còn 190,6 giờ: 200, `CANCELLED`, `refund_percentage` 80, hoàn 31.200đ, chủ sân nhận 7.800đ, ví khách 92.200đ, 1 `REFUND` và 1 `FORFEIT`<br>Còn 18 giờ: 200, `refund_percentage` 50, hoàn 19.500đ, chủ sân nhận 19.500đ, ví khách 80.500đ<br>Còn 6 giờ: 200, `refund_percentage` 0, 0 `REFUND`, 1 `FORFEIT` 39.000đ cho chủ sân, ví khách 61.000đ<br>Cả ba: ví hệ thống giảm 39.000đ, khung giờ về `AVAILABLE` |
| Result | Passed |

##### Test case 9 - Kết toán cọc cho chủ sân

| Test case | KT-01. Chủ sân xác nhận hoàn tất sau giờ chơi |
| --- | --- |
| Related Use case | U018 Xác nhận hoàn tất và kết toán cọc |
| Context | Khách mới đã cọc sân 2, ngày U, 18:00 đến 19:00 (cọc 39.000đ). Giờ hiện tại của API giả lập là 1 giờ sau `start_at`. Chủ sân cơ sở 1 đã đăng nhập |
| Input Data | Mã đơn vừa tạo |
| Expected Output | 200, `COMPLETED`, `settled_deposit_amount` 39.000đ, `transaction_type` `SETTLE`. Ví chủ sân tăng 39.000đ, ví hệ thống giảm 39.000đ, có đúng 1 `SETTLE` |
| Test steps | 1. Khách gọi `POST /bookings`, `POST /bookings/{id}/deposit`<br>2. Đặt giờ hiện tại của API sau `start_at` 1 giờ<br>3. Chủ sân gọi `POST /bookings/{id}/complete` |
| Actual Output | 200, `COMPLETED`, `settled_deposit_amount` 39.000đ, `transaction_type` `SETTLE`. Ví chủ sân tăng 39.000đ, ví hệ thống giảm 39.000đ, 1 giao dịch `SETTLE` |
| Result | Passed |

##### Test case 10 - Nhả giữ chỗ hết hạn

| Test case | DAT-02. Đơn quá 10 phút chưa cọc thì bị hủy và nhả khung giờ |
| --- | --- |
| Related Use case | U021 Nhả giữ chỗ hết hạn |
| Context | Khách A đã đăng nhập, Admin đã đăng nhập |
| Input Data | Sân 2, ngày T, khung 06:00 đến 07:00. `hold_expires_at` sửa thành 1 phút trước |
| Expected Output | Đơn chuyển `CANCELLED`. Khung 06:00 là `AVAILABLE`. Ví A không đổi, không có giao dịch ví |
| Test steps | 1. `POST /bookings`<br>2. Sửa `hold_expires_at`<br>3. Admin gọi `POST /admin/bookings/expire-holds`<br>4. `GET /courts/2/slots?date=` ngày T |
| Actual Output | Trước khi sửa hạn: khung 06:00 `HOLDING`<br>Bước 3: 200, `total_expired_bookings_cancelled` 1, `total_slots_released` 1<br>Đơn `CANCELLED`, khung 06:00 `AVAILABLE`, ví A 461.000đ trước và sau, 0 giao dịch mới |
| Result | Passed |

# 3 Kế hoạch kiểm thử

#### 3.1 Phạm vi

| | Trong phạm vi | Ngoài phạm vi |
| --- | --- | --- |
| Chức năng | Use case U001 đến U021 trong tài liệu phân tích (PA02) và ghép đội FR-26 đến FR-28 (khách hàng và chủ sân) | Đánh giá sân (FR-29), dashboard Admin (FR-30) |
| Quy định | QĐ1 đến QĐ7: giá theo thời điểm, chống đặt trùng, cọc 30%, hoàn cọc 80% / 50% / 0%, ví, trạng thái đơn | |
| Phi chức năng | NFR-03 toàn vẹn khi đồng thời, NFR-04 toàn vẹn dữ liệu và tiền, NFR-05 phân quyền | Đo hiệu năng (NFR-01, NFR-02), kiểm thử xâm nhập |

U003, U006, U009 đến U012 không có test case riêng, được kiểm qua unit test (`test_holidays_api.py`, `test_court_slots_api.py`...) và bước phụ của test case khác.

#### 3.2 Cấp kiểm thử và công cụ

| Cấp | Đối tượng | Công cụ | Chạy ở đâu | Phụ trách |
| --- | --- | --- | --- | --- |
| Đơn vị Backend | Hàm tính giá, cọc, hoàn cọc, OTP, phân quyền; từng endpoint | pytest trên SQLite trong bộ nhớ, email giả lập (`backend/tests`) | GitHub Actions mỗi PR | Tuân, Toàn viết; Hậu rà soát |
| Đơn vị Frontend | Form đăng ký, đăng nhập, chặn trang theo vai trò, ví, đặt cọc, lịch đặt và chi tiết đơn, ghép đội, tạo cơ sở | Vitest (`frontend/src/**/*.test.jsx`) | GitHub Actions mỗi PR | Đăng, Bảo |
| CSDL | Ràng buộc CHECK, UNIQUE, trigger | Script SQL `database/tests` T1 đến T5 | Chạy tay trên MariaDB | Bảo |
| Tích hợp API | Luồng nhiều bước qua API thật và CSDL thật, mỗi test mang mã test case | pytest trên MariaDB 10.11 (`backend/tests_scenarios`); Postman (`docs/postman-export`) | GitHub Actions mỗi PR; Postman trên máy và server dev | Hậu |
| Hệ thống | Thao tác trên giao diện theo từng use case | Trình duyệt | Server dev | Hậu, cả nhóm |
| Chấp nhận | Demo theo user story | Buổi Sprint Review | Server dev | PO, cả nhóm |
| Hồi quy | Toàn bộ test tự động | GitHub Actions; chạy lại Postman Collection | Mỗi PR vào `dev`, trước mỗi Sprint Review | Hậu |

#### 3.3 Kỹ thuật thiết kế test case

| Kỹ thuật | Cách áp dụng | Ví dụ |
| --- | --- | --- |
| Phân vùng tương đương | Chia đầu vào thành vùng hợp lệ và không hợp lệ, mỗi vùng một test case | Giờ thường, giờ cao điểm, cuối tuần (GIA-01 đến GIA-03); khách, chủ sân, Admin xem lịch đặt (LICH-01 đến LICH-03) |
| Giá trị biên | Kiểm đúng mốc, ngay trên và ngay dưới mốc | Hệ số 1,10 / 1,20 / 1,50 / 1,60 (SAN-04, SAN-05, GIA-07); số dư bằng đúng tiền cọc và thiếu 1đ (COC-02, COC-03); hủy đúng và ngay dưới mốc 24 giờ, 12 giờ (HUY-04, HUY-05) |
| Theo use case | Mỗi kịch bản chính và kịch bản phụ của use case có test case | U016 đặt cọc: thành công, thiếu tiền, hết hạn giữ chỗ, đơn của người khác (COC-01 đến COC-08) |
| Đồng thời | Gửi hai yêu cầu cùng lúc vào cùng dữ liệu | Hai người đặt cùng khung (TRUNG-05), cọc hai lần (COC-05), hủy hai lần (HUY-08) |
| Phân quyền | Gọi API bằng tài khoản sai vai trò hoặc không phải chủ dữ liệu | AUTH-06, COC-07, HUY-09, KT-05 |

#### 3.4 Môi trường và dữ liệu

| Môi trường | Cấu hình | Dùng cho |
| --- | --- | --- |
| CI (GitHub Actions) | Python 3, Node 24; MariaDB 10.11 chạy bằng `docker-compose.test.yml` cổng 3307 | Unit test, test tích hợp API, build giao diện |
| Máy cá nhân | Cùng `docker-compose.test.yml`; Backend chạy với `EMAIL_BACKEND=console`, OTP luôn là `123456` | Chạy lại test, Postman, lấy kết quả thực tế cho mục 2.2 |
| Server dev | Hosting Pterodactyl, MariaDB 10.11, bản `dev` mới nhất | Kiểm thử hệ thống, demo Sprint Review |

| Dữ liệu | Giá trị |
| --- | --- |
| Seed | `database/seeds/S1` đến `S4`, nạp lại từ đầu mỗi lần chạy, không dùng CSDL của server. Mật khẩu mọi tài khoản `TestPass123@` |
| Tài khoản | Admin `admin@scb.vn`; Chủ sân cơ sở 1 `owner1@scb.vn`; Chủ sân cơ sở 2 `owner2@scb.vn`; Khách A `customer.a@scb.vn` ví 500.000đ; Khách B `customer.b@scb.vn` ví 200.000đ; ví hệ thống 300.000đ |
| Sân | Sân 1, sân 2 của cơ sở 1, giá cơ sở 100.000đ/giờ, mở 06:00 đến 23:00 |
| Bảng giá cơ sở 1 | Cao điểm 17:00 đến 21:00 hệ số 1,30; thứ Bảy, Chủ nhật hệ số 1,40 |
| Ngày chơi | Ngày T là thứ Ba kế tiếp, ngày U là T + 7 ngày, để số tiền không đổi theo ngày chạy |

#### 3.5 Quy trình, lịch và tiêu chí đạt

| Bước | Việc | Thành phẩm |
| --- | --- | --- |
| Thiết kế | Viết test case từ user story, use case và QĐ1 đến QĐ7 | `docs/test-scenarios.md` |
| Chuẩn bị dữ liệu | Viết seed và chọn khung giờ riêng cho từng test case để chạy độc lập | `database/seeds` |
| Chạy | Hiện thực mã thành test pytest, request Postman hoặc script SQL | `backend/tests`, `backend/tests_scenarios`, `docs/postman-export`, `database/tests` |
| So sánh | Đối chiếu mã lỗi, số tiền, trạng thái đơn, số dư ví | Log CI, báo cáo Postman |
| Báo cáo | Test lỗi được tạo Bug trên Jira, giao lại người làm task | Mục 2 của tài liệu này |

| Sprint | Nhóm test case |
| --- | --- |
| Sprint 2, 3 | AUTH, SAN |
| Sprint 3 | GIA, DAT, COC, TRUNG, VI |
| Sprint 4 | HUY, KT, LICH, GHEP |
| Sprint 5 | Kiểm thử hệ thống trên giao diện, chạy lại toàn bộ |

| Tiêu chí | Nội dung |
| --- | --- |
| Bắt đầu chạy | API đã merge vào `dev`, có seed, CI đang xanh |
| Đạt | 100% test tự động trên CI đạt; mọi test case ở mục 2.2 có kết quả Passed |
| Lỗi | Test case Failed được ghi Bug trên Jira kèm mã test case. Không còn Bug mức Highest đang mở khi kết thúc Sprint |
