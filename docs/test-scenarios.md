# Kịch bản kiểm thử

Tài liệu liệt kê các tình huống cần kiểm thử của phần xác thực và phân quyền (mục 4), quản lý sân và bảng giá (mục 5), lịch đặt và ghép đội (mục 7), Admin, đánh giá sân và ảnh (mục 8) và phần tiền: tính giá, giữ chỗ, đặt cọc, đặt trùng, hủy và hoàn cọc, kết toán, ví. Mỗi kịch bản nêu tình huống và kết quả đúng, chưa đi vào từng bước hay dữ liệu cụ thể. Khi API hoàn thành, mỗi mã kịch bản được triển khai thành test case (unit test, test CSDL hoặc request Postman) mang cùng mã.

Quy định QĐ1 đến QĐ7 xem ở `docs/project-proposal.md`. Công thức tiền và luồng xử lý xem ở `docs/database-entities.md`.

## 1. Mẫu kịch bản

| Mã | Story | QĐ | Điều kiện trước | Các bước | Kết quả mong đợi | Kết quả thực tế |
| --- | --- | --- | --- | --- | --- | --- |
| `<NHÓM>-<số>` | Tên story | QĐ liên quan | Dữ liệu và trạng thái cần có | 1. Bước một<br>2. Bước hai | Kết quả cụ thể: số tiền, trạng thái, mã lỗi | Điền khi chạy test |

Nhóm: `AUTH` xác thực và phân quyền, `SAN` quản lý sân và bảng giá, `GIA` tính giá, `DAT` tạo đơn và giữ chỗ, `COC` đặt cọc, `TRUNG` đặt trùng, `HUY` hủy và hoàn cọc, `KT` kết toán, `VI` ví, `LICH` lịch đặt, `GHEP` ghép đội, `ADM` Admin cấp tiền, giao dịch và dashboard, `REV` đánh giá sân, `UP` ảnh.

## 2. Kịch bản mẫu có số tiền

Dữ liệu dùng chung: sân giá cơ sở 100.000đ/giờ, giờ cao điểm 17:00 đến 21:00 hệ số 1.30, cọc 30% tổng tiền. Khách A có ví 500.000đ, Khách B có ví 200.000đ. Đơn mẫu: Khách A đặt sân khung 18:00 đến 19:00 ngày thường, tiền sân 130.000đ, cọc 39.000đ. "T−30h" là thời điểm còn 30 giờ đến giờ chơi.

| Mã | Story | QĐ | Điều kiện trước | Các bước | Kết quả mong đợi | Kết quả thực tế |
| --- | --- | --- | --- | --- | --- | --- |
| GIA-02 | Tính tiền đặt sân | QĐ1, QĐ2 | Sân giá 100.000đ/giờ, cao điểm hệ số 1.30 | Xem trước giá khung 18:00 đến 19:00 ngày thường | Hệ số 1.30<br>Tiền sân 130.000đ, cọc 39.000đ, còn lại 91.000đ | |
| COC-01 | Đặt cọc | QĐ4, QĐ6 | Đơn mẫu đang chờ đặt cọc, còn hạn giữ chỗ | Khách A thanh toán cọc | Đơn chuyển "Đã đặt cọc"<br>Ví A 500.000đ còn 461.000đ<br>Ví hệ thống nhận 39.000đ, có 1 giao dịch cọc | |
| HUY-01 | Hủy và hoàn cọc | QĐ5 | Đơn mẫu đã đặt cọc | Khách A hủy ở T−30h | Hoàn 80%: 31.200đ vào ví A<br>Chủ sân nhận 7.800đ<br>Đơn "Đã hủy", khung giờ được nhả | |
| HUY-02 | Hủy và hoàn cọc | QĐ5 | Đơn mẫu đã đặt cọc | Khách A hủy ở T−18h | Hoàn 50%: 19.500đ vào ví A<br>Chủ sân nhận 19.500đ | |
| HUY-03 | Hủy và hoàn cọc | QĐ5 | Đơn mẫu đã đặt cọc | Khách A hủy ở T−6h | Không hoàn<br>Chủ sân nhận toàn bộ 39.000đ | |
| TRUNG-01 | Chống đặt trùng | QĐ3 | Khách A đã đặt cọc đơn mẫu | Khách B đặt cùng sân, ngày, khung 18:00 đến 19:00 | Bị từ chối `SLOT_ALREADY_BOOKED` (409)<br>Không tạo đơn cho B, ví B vẫn 200.000đ | |

## 3. Danh sách tình huống cần kiểm thử

Cột "Cấp" là nơi nên kiểm: Unit (hàm tính, không cần CSDL), DB (ràng buộc CSDL, cần MySQL), API (luồng qua API, cần API và MySQL).

### Tính giá

| Mã | Tình huống | Kết quả đúng | QĐ | Cấp |
| --- | --- | --- | --- | --- |
| GIA-01 | Giờ thường | Dùng giá cơ sở của sân, hệ số 1.00 | QĐ1 | Unit |
| GIA-02 | Giờ cao điểm | Nhân hệ số cao điểm (xem mục 2) | QĐ1 | Unit |
| GIA-03 | Cuối tuần, ngày lễ | Nhân hệ số của quy tắc tương ứng | QĐ1 | Unit |
| GIA-04 | Khung giờ thuộc nhiều quy tắc | Lấy hệ số cao nhất, không cộng dồn | QĐ1 | Unit |
| GIA-05 | Đơn nhiều khung giờ | Hệ số tính riêng từng khung, tổng tiền bằng tổng các khung | QĐ1, QĐ2 | Unit |
| GIA-06 | Khung giờ sát ranh giới cao điểm | Khung bắt đầu đúng giờ mở cao điểm tính cao điểm, khung bắt đầu đúng giờ kết thúc thì không | QĐ1 | Unit |
| GIA-07 | Hệ số ở biên cho phép và ngoài biên | Biên dưới, biên trên được chấp nhận. Ngoài biên bị từ chối | QĐ1 | DB |
| GIA-08 | Quy tắc giá sai dạng (cuối tuần có giờ, ngày lễ thiếu ngày) | Bị từ chối, không lưu | QĐ1 | DB |
| GIA-09 | Đổi bảng giá sau khi đã có đơn | Đơn cũ giữ nguyên giá đã chụp, chỉ đơn mới theo giá mới | QĐ1, QĐ2 | API |
| GIA-10 | Client tự gửi số tiền lên | Server bỏ qua, tự tính lại | QĐ2 | API |
| GIA-11 | Sửa giá cơ sở từng khung | Đơn mới dùng giá mới, đơn cũ giữ giá đã chốt | QĐ2 | API |

### Tạo đơn và giữ chỗ

| Mã | Tình huống | Kết quả đúng | QĐ | Cấp |
| --- | --- | --- | --- | --- |
| DAT-01 | Tạo đơn hợp lệ | Trạng thái "Chờ đặt cọc", giữ khung giờ, chưa trừ tiền ví | QĐ3, QĐ7 | API |
| DAT-02 | Quá hạn giữ chỗ mà chưa cọc | Đơn tự hủy, khung giờ trống lại, không có giao dịch ví | QĐ3, QĐ7 | API |
| DAT-03 | Giờ chơi sát hơn thời hạn giữ chỗ | Hạn giữ chỗ không vượt quá giờ chơi | QĐ3 | Unit |
| DAT-04 | Đặt khung giờ đã qua hoặc đang diễn ra | Bị từ chối | QĐ3 | API |
| DAT-05 | Đặt ngoài giờ hoạt động của sân, hoặc sân tạm dừng | Bị từ chối | QĐ3 | DB |
| DAT-06 | Chưa đăng nhập | Bị từ chối 401 | QĐ7 | API |
| DAT-07 | Chủ sân đặt sân của cơ sở khác | Đặt và cọc như khách | QĐ7 | API |
| DAT-08 | Chủ sân đặt sân của cơ sở mình | Bị từ chối | QĐ7 | API |
| DAT-09 | Xem lưới giờ sau khi đơn nhiều khung đã kết toán | Khung chưa kết thúc vẫn `BOOKED` | QĐ3 | API |

### Đặt cọc

| Mã | Tình huống | Kết quả đúng | QĐ | Cấp |
| --- | --- | --- | --- | --- |
| COC-01 | Cọc đơn hợp lệ | Trừ ví khách, cộng ví hệ thống, đơn "Đã đặt cọc" (xem mục 2) | QĐ4, QĐ6 | API |
| COC-02 | Số dư đúng bằng tiền cọc | Thành công, ví về 0 | QĐ6 | API |
| COC-03 | Số dư thiếu dù chỉ 1đ | Bị từ chối `WALLET_INSUFFICIENT_BALANCE`, ví và đơn giữ nguyên | QĐ4, QĐ6 | DB |
| COC-04 | Cọc đơn đã quá hạn giữ chỗ | Bị từ chối, không trừ tiền | QĐ7 | API |
| COC-05 | Gửi trùng hoặc đồng thời yêu cầu cọc cùng đơn | Chỉ trừ tiền một lần, một giao dịch cọc | QĐ6 | API |
| COC-06 | Hai đơn cọc đồng thời, tổng vượt số dư | Một đơn thành công, một đơn bị từ chối, ví không âm | QĐ6 | DB |
| COC-07 | Cọc đơn của người khác | Bị từ chối 403 | QĐ7 | API |
| COC-08 | Cọc đơn đã hủy hoặc đã hoàn tất | Bị từ chối, không trừ tiền | QĐ7 | API |

### Đặt trùng khung giờ

| Mã | Tình huống | Kết quả đúng | QĐ | Cấp |
| --- | --- | --- | --- | --- |
| TRUNG-01 | Đặt khung giờ đã được cọc | Bị từ chối 409 (xem mục 2) | QĐ3 | DB |
| TRUNG-02 | Đặt khung giờ người khác đang giữ chỗ còn hạn | Bị từ chối 409 | QĐ3 | DB |
| TRUNG-03 | Đơn nhiều khung giờ, một khung bị trùng | Cả đơn bị từ chối, không giữ khung nào | QĐ3 | API |
| TRUNG-04 | Khung liền kề, khác sân, khác ngày | Không coi là trùng, đặt được | QĐ3 | DB |
| TRUNG-05 | Hai người đặt cùng khung cùng lúc | Chỉ một người thành công | QĐ3 | DB |
| TRUNG-06 | Đặt lại khung giờ vừa được hủy | Đặt được | QĐ3, QĐ5 | API |

### Hủy và hoàn cọc

| Mã | Tình huống | Kết quả đúng | QĐ | Cấp |
| --- | --- | --- | --- | --- |
| HUY-01 | Hủy từ 24 giờ trở lên | Hoàn 80% cọc, phần còn lại cho chủ sân (xem mục 2) | QĐ5 | Unit, API |
| HUY-02 | Hủy từ 12 đến dưới 24 giờ | Hoàn 50% cọc (xem mục 2) | QĐ5 | Unit, API |
| HUY-03 | Hủy dưới 12 giờ | Không hoàn, chủ sân nhận toàn bộ cọc (xem mục 2) | QĐ5 | Unit, API |
| HUY-04 | Hủy đúng mốc 24 giờ hoặc 12 giờ | Tính theo mức cao hơn của mốc đó | QĐ5 | Unit |
| HUY-05 | Hủy ngay dưới mốc 24 giờ hoặc 12 giờ | Tính theo mức thấp hơn | QĐ5 | Unit |
| HUY-06 | Hủy đơn chưa cọc | Đơn hủy, nhả khung giờ, không có giao dịch ví | QĐ5, QĐ7 | API |
| HUY-07 | Hủy từ giờ bắt đầu trở đi | Bị từ chối, đơn giữ nguyên | QĐ7 | API |
| HUY-08 | Hủy hai lần hoặc đồng thời | Chỉ hoàn một lần | QĐ6 | API |
| HUY-09 | Hủy đơn của người khác | Bị từ chối 403 | QĐ7 | API |
| HUY-10 | Hủy đơn đã hoàn tất | Bị từ chối | QĐ7 | API |
| HUY-11 | Số tiền xem trước hoàn so với số hoàn thực tế | Bằng nhau | QĐ5 | API |
| HUY-12 | Đơn nhiều khung giờ | Hoàn tính trên tổng tiền cọc của đơn | QĐ5 | Unit |
| HUY-13 | Số tiền hoàn có phần lẻ | Hoàn cộng phần chuyển cho chủ sân luôn bằng đúng tiền cọc | QĐ5, QĐ6 | Unit |

### Kết toán cho chủ sân

| Mã | Tình huống | Kết quả đúng | QĐ | Cấp |
| --- | --- | --- | --- | --- |
| KT-01 | Xác nhận hoàn tất sau giờ chơi | Cọc chuyển từ ví hệ thống sang ví chủ sân, đơn "Đã thanh toán hoàn tất" | QĐ6, QĐ7 | API |
| KT-02 | Xác nhận trước giờ chơi | Bị từ chối | QĐ7 | API |
| KT-03 | Đơn chưa cọc hoặc đã hủy | Không kết toán được | QĐ7 | DB |
| KT-04 | Xác nhận hai lần hoặc đồng thời | Chỉ chuyển tiền một lần | QĐ6 | API |
| KT-05 | Người không phải chủ sân của cơ sở xác nhận | Bị từ chối 403 | QĐ7 | API |

### Ví

| Mã | Tình huống | Kết quả đúng | QĐ | Cấp |
| --- | --- | --- | --- | --- |
| VI-01 | Admin cấp tiền | Số dư tăng, có giao dịch ghi người cấp | QĐ6 | API |
| VI-02 | Số tiền cấp bằng 0, âm hoặc có phần lẻ | Bị từ chối | QĐ6 | DB |
| VI-03 | Người không phải Admin cấp tiền | Bị từ chối 403 | QĐ6 | API |
| VI-04 | Xem lịch sử giao dịch | Đủ giao dịch, đúng loại, chỉ thấy ví của mình | QĐ6 | API |
| VI-05 | Sau cọc, hủy, kết toán | Tổng số dư các ví không đổi, số dư mỗi ví khớp tổng giao dịch của ví đó | QĐ6 | DB |

### Lịch đặt

| Mã | Tình huống | Kết quả đúng | QĐ | Cấp |
| --- | --- | --- | --- | --- |
| LICH-01 | Khách xem danh sách đơn | Chỉ thấy đơn của mình | QĐ7 | API |
| LICH-02 | Chủ sân xem danh sách đơn | Chỉ thấy đơn của cơ sở mình | QĐ7 | API |
| LICH-03 | Admin xem danh sách đơn | Thấy đơn của mọi người | QĐ7 | API |
| LICH-04 | Lọc theo trạng thái và ngày | Chỉ trả đơn khớp bộ lọc | | API |
| LICH-05 | Xem chi tiết đơn | Đủ khung giờ, dịch vụ và bảng kê tiền do server tính | QĐ2 | API |
| LICH-06 | Xem chi tiết đơn không thuộc quyền | Bị từ chối 403 | QĐ7 | API |
| LICH-07 | Chưa đăng nhập | Bị từ chối 401 | QĐ7 | API |

### Ghép đội

| Mã | Tình huống | Kết quả đúng | QĐ | Cấp |
| --- | --- | --- | --- | --- |
| GHEP-01 | Tạo bài từ đơn đã cọc | Bài "Đang mở", hiện trong danh sách | | API |
| GHEP-02 | Tạo bài từ đơn chưa cọc | Bị từ chối | | API |
| GHEP-03 | Tạo bài từ đơn của người khác | Bị từ chối 403 | QĐ7 | API |
| GHEP-04 | Ứng tuyển | Đơn ứng tuyển "Chờ duyệt", chủ bài thấy trong danh sách ứng viên | | API |
| GHEP-05 | Tự ứng tuyển bài của mình | Bị từ chối | | API |
| GHEP-06 | Ứng tuyển trùng | Bị từ chối 409 | | API |
| GHEP-07 | Duyệt đủ số người cần | Bài tự đóng, ứng tuyển tiếp bị từ chối | | API |
| GHEP-08 | Người không phải chủ bài duyệt hoặc xem ứng viên | Bị từ chối 403 | QĐ7 | API |
| GHEP-09 | Hủy đơn đang có bài mở | Bài bị hủy, đơn ứng tuyển chờ duyệt bị từ chối | QĐ5 | API |

### Admin

| Mã | Tình huống | Kết quả đúng | QĐ | Cấp |
| --- | --- | --- | --- | --- |
| ADM-01 | Cấp tiền cho khách hàng | Số dư tăng đúng số cấp, có 1 `TOPUP` ghi admin cấp | QĐ6 | API |
| ADM-02 | Cấp cho chủ sân đúng mức tối đa 50.000.000đ | Thành công | QĐ6 | API |
| ADM-03 | Cấp cho admin hoặc tài khoản hệ thống | Bị từ chối, số dư và sổ cái giữ nguyên | QĐ6 | API |
| ADM-04 | Cấp vượt 50.000.000đ | Bị từ chối, số dư giữ nguyên | QĐ6 | API |
| ADM-05 | Admin xem giao dịch, lọc theo người, loại, ngày | Đúng giao dịch, mới nhất trước | QĐ6 | API |
| ADM-06 | Vai trò khác xem giao dịch hoặc dashboard | Bị từ chối 403 | QĐ7 | API |
| ADM-07 | Dashboard | Chỉ số đổi đúng sau khi cấp tiền và đặt cọc | QĐ6 | API |

### Đánh giá sân

| Mã | Tình huống | Kết quả đúng | QĐ | Cấp |
| --- | --- | --- | --- | --- |
| REV-01 | Chủ đơn đánh giá đơn đã hoàn tất | Có đánh giá ở chi tiết đơn và danh sách đánh giá của cơ sở | | API |
| REV-02 | Đánh giá đơn chưa hoàn tất | Bị từ chối | | API |
| REV-03 | Đánh giá lần 2 | Bị từ chối 409, đơn chỉ có 1 đánh giá | | API |
| REV-04 | `rating` ngoài 1 đến 5 hoặc không nguyên | Bị từ chối 422, không lưu | | API |
| REV-05 | Điểm trung bình của cơ sở | `avg_rating` làm tròn 1 chữ số thập phân, `review_count` đúng, tính gộp các sân con | | API |
| REV-06 | Người không phải chủ đơn đánh giá | Bị từ chối 403, kể cả chủ cơ sở có đơn, không lưu | | API |

### Ảnh

| Mã | Tình huống | Kết quả đúng | QĐ | Cấp |
| --- | --- | --- | --- | --- |
| UP-01 | Tải và thay ảnh đại diện | Hồ sơ trả URL mới, ảnh cũ bị xóa | | API |
| UP-02 | Thêm, xóa ảnh cơ sở và sân con | Chi tiết cơ sở, sân trả đúng `photos` | | API |
| UP-03 | Sai loại tệp | Bị từ chối 415, không lưu | | API |
| UP-04 | Quá dung lượng | Bị từ chối 413. Tệp đúng 5 MB vẫn được nhận | | API |
| UP-05 | Quá số ảnh | Ảnh thứ 11 của cơ sở, thứ 6 của sân bị từ chối 409 | | API |
| UP-06 | Chủ cơ sở khác thêm, xóa ảnh | Bị từ chối 403, ảnh giữ nguyên | QĐ7 | API |

## 4. Kịch bản xác thực và phân quyền - Epic 1 (SCB-67)

Endpoint xem ở `docs/api-endpoints.md` mục 1.1 đến 1.6 và 2.3. Từ Sprint 3 đăng ký phải có OTP: gọi `POST /auth/otp` (mục 1.5) trước rồi gửi `otp_code` khi `POST /auth/register` (mục 1.1). Ở máy cá nhân và CI (`EMAIL_BACKEND=console`, không phải production) mã OTP luôn là `123456`. Dữ liệu dùng chung lấy từ seed `database/seeds/S2__seed_e2.sql`, tài khoản và mật khẩu xem ở `database/README.md`. Dùng Khách A (`customer.a@scb.vn`, số điện thoại `0900000004`, mật khẩu `TestPass123@`). Test chạy trên CSDL test đã nạp seed. Người đăng ký mới trong AUTH-01 dùng email `new.user@scb.vn` và số điện thoại `0900000010`, không có trong seed.

| Mã | Story | QĐ | Điều kiện trước | Các bước | Kết quả mong đợi |
| --- | --- | --- | --- | --- | --- |
| AUTH-01 | Đăng ký tài khoản | QĐ6 | Seed đã nạp, chưa có `new.user@scb.vn` | 1. `POST /auth/otp` (gửi OTP) với email `new.user@scb.vn`, `purpose` = `REGISTER`<br>2. `POST /auth/register` với email `new.user@scb.vn`, phone `0900000010`, role `customer`, `otp_code` = `123456`<br>3. Đăng nhập rồi `GET /auth/me` | Bước 1: 200<br>Bước 2: 201, `role` = `customer`, có `wallet_id`, `balance` = 0<br>Bước 3: `wallet.balance` = 0đ, không có giao dịch ví<br>Phản hồi không chứa mật khẩu |
| AUTH-02 | Đăng ký trùng email | | Seed đã nạp | `POST /auth/otp` với email `customer.a@scb.vn`, `purpose` = `REGISTER` | 409 `AUTH_EMAIL_EXISTS`<br>Không gửi OTP, không tạo user, không tạo ví |
| AUTH-03 | Đăng ký trùng số điện thoại | | Seed đã nạp | 1. `POST /auth/otp` với email `phone.dup@scb.vn` (chưa có tài khoản), `purpose` = `REGISTER`<br>2. `POST /auth/register` với email `phone.dup@scb.vn`, phone `0900000004`, `otp_code` = `123456` | Bước 2: 409 `AUTH_PHONE_EXISTS`<br>Không tạo user, không tạo ví |
| AUTH-04 | Đăng nhập sai mật khẩu | | Seed đã nạp | `POST /auth/login` với email `customer.a@scb.vn`, mật khẩu `SaiMatKhau123@` | 401 `AUTH_INVALID_CREDENTIALS`<br>Không có `access_token` |
| AUTH-05 | Gọi API cần đăng nhập khi thiếu token | QĐ7 | Không gửi header `Authorization` | `GET /auth/me` | 401 `AUTH_UNAUTHORIZED` |
| AUTH-06 | Khách gọi API của chủ sân | QĐ7 | Khách A đã đăng nhập, có `access_token` | `POST /facilities` với token của Khách A, body hợp lệ | 403 `AUTH_FORBIDDEN`<br>Không tạo cơ sở |

### 4.1. OTP và đặt lại mật khẩu (SCB-175)

Endpoint: `POST /auth/otp` gửi mã OTP 6 số qua email (mục 1.5), `POST /auth/register` đăng ký kèm `otp_code` (mục 1.1), `POST /auth/password/reset` đặt lại mật khẩu bằng OTP (mục 1.6). Luật: mã có hạn 5 phút, chỉ dùng một lần, gửi lại sau 60 giây, sai 5 lần thì mã bị hủy. HTTP status của các mã `AUTH_OTP_*` xem ở `docs/api-conventions.md`.

Dữ liệu lấy từ seed E3 (`database/seeds/S3__seed_e3.sql`), mọi dòng OTP trong seed đều có mã `123456`. Ca nào cần OTP mới thì tự gọi `POST /auth/otp` với email riêng của ca đó (`otp.wrong@`, `otp.attempts@`, `otp.resend@`), mã cũng là `123456`. OTP trong seed:

| Email | `purpose` | Trạng thái OTP trong seed |
| --- | --- | --- |
| `newuser@scb.vn` | `REGISTER` | Còn hạn, `attempts` = 0, chưa dùng. Chỉ AUTH-07 dùng |
| `late@scb.vn` | `REGISTER` | Hết hạn 1 phút trước |
| `locked@scb.vn` | `REGISTER` | Còn hạn, `attempts` = 5 |
| `done@scb.vn` | `REGISTER` | Còn hạn, đã dùng (`consumed_at` có giá trị) |
| `customer.a@scb.vn` | `RESET_PASSWORD` | Còn hạn, chưa dùng. Tài khoản có thật, mật khẩu `TestPass123@` |

| Mã | Story | QĐ | Điều kiện trước | Các bước | Kết quả mong đợi |
| --- | --- | --- | --- | --- | --- |
| AUTH-07 | Đăng ký đúng OTP | QĐ6 | Seed E3 đã nạp, chưa có user `newuser@scb.vn` | `POST /auth/register` với email `newuser@scb.vn`, phone `0900000021`, role `customer`, `otp_code` = `123456` | 201, có `wallet_id`, `balance` = 0<br>OTP chuyển sang đã dùng |
| AUTH-08 | Sai OTP | | Chưa có user `otp.wrong@scb.vn` | 1. `POST /auth/otp` với email `otp.wrong@scb.vn`, `purpose` = `REGISTER`<br>2. `POST /auth/register` với email `otp.wrong@scb.vn`, `otp_code` = `000000` | Bước 2: `AUTH_OTP_INVALID`<br>Không tạo user, `attempts` của OTP tăng lên 1 |
| AUTH-09 | OTP hết hạn | | Seed E3 đã nạp | `POST /auth/register` với email `late@scb.vn`, `otp_code` = `123456` | `AUTH_OTP_EXPIRED`<br>Không tạo user |
| AUTH-10 | Sai 5 lần | | Chưa có user `otp.attempts@scb.vn` | 1. `POST /auth/otp` với email `otp.attempts@scb.vn`, `purpose` = `REGISTER`<br>2. `POST /auth/register` với `otp_code` = `000000`, lặp 4 lần<br>3. Gửi sai lần thứ 5<br>4. Gửi đúng `123456`<br>5. `POST /auth/register` với email `locked@scb.vn` (seed, đã sai 5 lần), `otp_code` = `123456` | Bước 2: cả 4 lần trả `AUTH_OTP_INVALID`<br>Bước 3: `AUTH_OTP_TOO_MANY_ATTEMPTS`<br>Bước 4, 5: bị từ chối, không tạo user |
| AUTH-11 | OTP đã dùng | | Seed E3 đã nạp | `POST /auth/register` với email `done@scb.vn`, `otp_code` = `123456` | Bị từ chối, không tạo user |
| AUTH-12 | Gửi lại OTP trong 60 giây | | Chưa có OTP nào của `otp.resend@scb.vn` | 1. `POST /auth/otp` với email `otp.resend@scb.vn`, `purpose` = `REGISTER`<br>2. Gọi lại ngay | Bước 1: 200<br>Bước 2: `AUTH_OTP_TOO_SOON`, không gửi mail mới |
| AUTH-13 | Đặt lại mật khẩu | | Seed E3 đã nạp | 1. `POST /auth/password/reset` với email `customer.a@scb.vn`, `otp_code` = `123456`, `new_password` = `MatKhauMoi123@`<br>2. Đăng nhập bằng mật khẩu cũ `TestPass123@`<br>3. Đăng nhập bằng `MatKhauMoi123@` | Bước 1: 200<br>Bước 2: 401 `AUTH_INVALID_CREDENTIALS`<br>Bước 3: 200, có `access_token` |
| AUTH-14 | Quên mật khẩu với email không tồn tại | | Không có user `khong.co@scb.vn` | `POST /auth/otp` với email `khong.co@scb.vn`, `purpose` = `RESET_PASSWORD` | 200, cùng câu thông báo như email có thật<br>Vẫn lưu một dòng OTP để tính cooldown (API 1.5), không gửi mail |
| AUTH-15 | Giới hạn đăng nhập theo email | | Email thử nghiệm mới | Gửi 6 yêu cầu `POST /auth/login` với cùng email và mật khẩu sai trong 15 phút. Pytest gửi đồng thời, Postman gửi tuần tự. | 5 phản hồi `401 AUTH_INVALID_CREDENTIALS` và 1 phản hồi `429 AUTH_LOGIN_TOO_MANY_ATTEMPTS` có `Retry-After` |
| AUTH-16 | Đăng xuất thu hồi token | FR-03 | Khách A đã đăng nhập, có `access_token` | 1. `POST /auth/logout` với token đó<br>2. `GET /auth/me` với cùng token | Bước 1: 200<br>Bước 2: 401 `AUTH_TOKEN_INVALID`<br>Token của phiên đăng nhập khác vẫn dùng được |
| AUTH-17 | Đặt lại mật khẩu thu hồi token cũ | FR-03 | Người dùng đã đăng nhập, có `access_token`. Pytest dùng user tự đăng ký | 1. `POST /auth/password/reset` với OTP đúng<br>2. `GET /auth/me` với token cũ<br>3. Đăng nhập bằng mật khẩu mới rồi `GET /auth/me` | Bước 2: 401 `AUTH_TOKEN_INVALID`<br>Bước 3: 200 |

AUTH-13 đổi mật khẩu của Khách A rồi trả lại mật khẩu cũ khi kết thúc (pytest ghi lại hash cũ, Postman xin OTP mới để đặt lại), nên chạy theo thứ tự nào cũng được.

## 5. Kịch bản quản lý sân và bảng giá - Epic 2 (SCB-2)

Endpoint xem ở `docs/api-endpoints.md` mục 2.7, 2.8. Dữ liệu dùng chung lấy từ seed `database/seeds/S2__seed_e2.sql`: cơ sở 1 của `owner1@scb.vn` (Chủ sân A), sân 1 và sân 2 giá cơ sở 100.000đ/giờ, giờ mở 06:00 đến 23:00. Bảng giá seed của cơ sở 1 có 3 quy tắc: cao điểm 17:00 đến 21:00 hệ số 1,30, thứ Bảy hệ số 1,40, Chủ nhật hệ số 1,40. Các kịch bản giá chỉ kiểm hệ số và việc lưu quy tắc, tính tiền đặt sân thuộc Sprint 3.

| Mã | Story | QĐ | Điều kiện trước | Các bước | Kết quả mong đợi |
| --- | --- | --- | --- | --- | --- |
| SAN-01 | Hệ số giờ cao điểm | QĐ1 | Seed đã nạp. Ngày chơi là thứ Ba, không phải ngày lễ | Lấy hệ số của sân 1 khung 18:00 đến 19:00 | Hệ số 1,30<br>Giá khung 100.000 × 1,30 = 130.000đ |
| SAN-02 | Nhiều quy tắc cùng khớp | QĐ1 | Seed đã nạp. Ngày chơi là thứ Bảy, không phải ngày lễ | Lấy hệ số của sân 1 khung 18:00 đến 19:00 | Khớp cao điểm 1,30 và cuối tuần 1,40, lấy hệ số lớn nhất 1,40, không cộng dồn<br>Giá khung 100.000 × 1,40 = 140.000đ |
| SAN-03 | Ngoài mọi quy tắc | QĐ1 | Seed đã nạp. Ngày chơi là thứ Ba, không phải ngày lễ | Lấy hệ số của sân 1 khung 10:00 đến 11:00 | Hệ số 1,00<br>Giá khung 100.000đ |
| SAN-04 | Hệ số dưới biên | QĐ1 | Chủ sân A đã đăng nhập | `POST /facilities/1/pricing-rules` với một quy tắc `PEAK_HOUR` hệ số 1,10 | 422 `VALIDATION_ERROR`<br>Không lưu, bảng giá cơ sở 1 vẫn 3 quy tắc như seed |
| SAN-05 | Hệ số trên biên | QĐ1 | Chủ sân A đã đăng nhập | `POST /facilities/1/pricing-rules` với một quy tắc `PEAK_HOUR` hệ số 1,60 | 422 `VALIDATION_ERROR`<br>Không lưu, bảng giá cơ sở 1 vẫn 3 quy tắc như seed |
| SAN-06 | Sửa sân của chủ khác | QĐ7 | Chủ sân cơ sở 2 (`owner2@scb.vn`, không sở hữu sân 1) đã đăng nhập | `PATCH /courts/1` với token của Chủ sân cơ sở 2, đổi `name` | 403 `AUTH_FORBIDDEN`<br>Tên sân 1 không đổi |
| SAN-07 | Đổi giờ khi còn lịch cọc | QĐ3, QĐ7 | Có đơn "Đã đặt cọc" của sân 1 ngày mai, khung 22:00 đến 23:00. Chủ sân A đã đăng nhập | `PATCH /courts/1` đổi `close_time` thành `22:00:00` | 400 `CANNOT_UPDATE_COURT_SCHEDULE_ACTIVE_BOOKINGS`<br>`close_time` sân 1 vẫn 23:00, `court_slots` không đổi |
| SAN-08 | Đổi giờ khi không có lịch | QĐ3 | Sân 2 không có đơn đặt cọc nào. Chủ sân A đã đăng nhập | `PATCH /courts/2` đổi `close_time` thành `22:00:00` | 200<br>`close_time` sân 2 là 22:00<br>`court_slots` khung 22:00 đến 23:00 của sân 2 chuyển `is_active = false`, các khung từ 06:00 đến 22:00 vẫn `true` |
| SAN-09 | Giờ hủy đơn khi ngưng sân | | Có sân test đang hoạt động, có đơn `PENDING_DEPOSIT` và không có đơn `DEPOSITED` trong tương lai | Chủ sân gọi `PATCH /courts/{id}` với `is_active = false`, rồi gọi `GET /bookings/{id}` cho đơn bị hủy | Đơn `CANCELLED`. `cancelled_at` và `released_at` trong CSDL cùng lưu giờ Việt Nam tại thời điểm tạm ngưng. API trả `cancelled_at` tương ứng theo UTC |

## 6. Kịch bản đặt sân, đặt cọc và ví - Epic 3, Epic 5 (SCB-176)

Mục 3 chỉ nêu tình huống. Mục này chọn các ca chạy qua API và ghi đủ dữ liệu, các bước, số tiền.

Endpoint:

| Mục | Endpoint | Việc |
| --- | --- | --- |
| 2.8 | `POST /facilities/{id}/pricing-rules` | Chủ sân thay bảng giá của cơ sở |
| 3.1 | `GET /courts/{id}/slots?date=` | Xem lưới khung giờ trống của sân |
| 3.3 | `POST /bookings` | Tạo đơn, giữ chỗ 10 phút, chưa trừ ví |
| 3.4 | `POST /bookings/{id}/deposit` | Đặt cọc 30% từ ví |
| 3.7 | `POST /admin/bookings/expire-holds` | Admin nhả các đơn giữ chỗ đã hết hạn |
| 5.1 | `GET /wallets/me` | Xem số dư ví |
| 5.2 | `GET /wallets/me/transactions` | Xem lịch sử giao dịch ví |
| 5.3 | `POST /admin/wallet-topups` | Admin cấp tiền vào ví |
| 5.4 | `GET /admin/users?search=` | Admin tìm người dùng |

Dữ liệu chung, lấy từ seed S2 và S3 (`database/README.md` mục 3). Mật khẩu mọi tài khoản là `TestPass123@`.

| Dữ liệu | Giá trị |
| --- | --- |
| Tài khoản | Admin `admin@scb.vn` (id 2). Chủ sân cơ sở 1 `owner1@scb.vn`. Khách A `customer.a@scb.vn` (id 5), ví 500.000đ. Khách B `customer.b@scb.vn` (id 6), ví 200.000đ. Ví hệ thống 100.000đ |
| Sân | Sân 1 và sân 2 thuộc cơ sở 1, giá cơ sở 100.000đ/giờ, mở 06:00 đến 23:00 |
| Bảng giá cơ sở 1 | Cao điểm 17:00 đến 21:00 hệ số 1,30. Thứ Bảy, Chủ nhật hệ số 1,40 |
| Đơn seed | Đơn id 1, `DEPOSITED`, của Khách B, sân 1, ngày mai, 08:00 đến 10:00. "Ngày mai" tính theo giờ VN, giống API |
| Ngày T | Thứ Ba kế tiếp, không phải ngày lễ. Không dùng "ngày mai" cho ca có số tiền vì ngày mai có thể là cuối tuần |
| Khách mới | Tài khoản đăng ký mới trong ca (ví 0đ), Admin cấp tiền bằng 5.3 |

Mỗi ca đặt một khung giờ riêng để các ca không đặt trùng nhau. Chạy lại phải nạp lại seed. Số dư ghi trong bảng là số khi vừa nạp seed. Khi chạy nhiều ca liền nhau, kiểm phần chênh lệch số dư trước và sau ca.

| Mã | Story | QĐ | Điều kiện trước | Các bước | Kết quả mong đợi |
| --- | --- | --- | --- | --- | --- |
| GIA-09 | Đổi bảng giá sau khi có đơn | QĐ1, QĐ2 | Khách A, chủ sân cơ sở 1 đã đăng nhập | 1. Khách A gọi 3.3 đặt sân 1, ngày T, 20:00 đến 21:00<br>2. Chủ sân gọi 2.8 đổi cao điểm thành hệ số 1,50, giữ các quy tắc khác<br>3. Khách A gọi 3.3 đặt sân 2, ngày T, 20:00 đến 21:00<br>4. Chủ sân trả bảng giá về như seed | Bước 1: `total_amount` 130.000đ, cọc 39.000đ<br>Bước 3: `total_amount` 150.000đ, cọc 45.000đ<br>Đơn bước 1 vẫn 130.000đ |
| GIA-10 | Client tự gửi số tiền | QĐ2 | Khách A đã đăng nhập | Gọi 3.3 đặt sân 1, ngày T, 19:00 đến 20:00, body thêm `"total_amount": 1000, "deposit_amount": 300` | Server bỏ qua, `total_amount` 130.000đ, cọc 39.000đ |
| GIA-11 | Sửa giá cơ sở từng khung | QĐ2 | Sân thử có giá cơ sở 100.000đ và có đơn đã tạo | Chủ sân gọi 2.15 đổi một khung thành 140.000đ, rồi đọc giá ở 3.1 và chi tiết đơn cũ ở 3.6 | 3.1 trả giá mới cho khung đã sửa. Đơn cũ giữ giá cơ sở, giá chốt và tổng tiền |
| DAT-01 | Tạo đơn hợp lệ | QĐ3, QĐ7 | Khách A đã đăng nhập, ví 500.000đ | 1. Gọi 3.3 đặt sân 1, ngày T, 12:00 đến 13:00<br>2. Gọi 3.1 sân 1 ngày T<br>3. Gọi 5.1, 5.2 | Bước 1: 201, `PENDING_DEPOSIT`, `total_amount` 100.000đ, cọc 30.000đ, `hold_expires_at` khoảng 10 phút sau lúc gọi<br>Bước 2: khung 12:00 là `HOLDING`<br>Bước 3: ví vẫn 500.000đ, không có giao dịch mới |
| DAT-02 | Hết hạn giữ chỗ | QĐ3, QĐ7 | Khách A đã đăng nhập. Chỉ chạy bằng pytest | 1. Gọi 3.3 đặt sân 2, ngày T, 06:00 đến 07:00<br>2. Sửa DB: `hold_expires_at = NOW() - INTERVAL 1 MINUTE`<br>3. Admin gọi 3.7<br>4. Gọi 3.1 sân 2 ngày T | Bước 3: đơn chuyển `CANCELLED`<br>Bước 4: khung 06:00 là `AVAILABLE`<br>Ví A không đổi, không có giao dịch ví |
| DAT-04 | Đặt khung giờ đã qua | QĐ3 | Khách A đã đăng nhập | Gọi 3.3 đặt sân 1, ngày hôm qua, 10:00 đến 11:00 | 400 `INVALID_BOOKING_TIME`. Không tạo đơn |
| DAT-06 | Chưa đăng nhập | QĐ7 | Không gửi `Authorization` | Gọi 3.3 đặt sân 1, ngày T, 11:00 đến 12:00 | 401 `AUTH_UNAUTHORIZED`. Không tạo đơn |
| DAT-09 | Xem lưới giờ sau khi kết toán | QĐ3 | Đơn nhiều khung đã chuyển `COMPLETED` và còn khung chưa đến giờ kết thúc | Gọi 3.1 với sân và ngày chơi của đơn | Khung chưa kết thúc và chưa nhả vẫn `BOOKED`. Khung đã kết thúc là `UNAVAILABLE` |
| COC-01 | Cọc đơn hợp lệ | QĐ4, QĐ6 | Khách A ví 500.000đ, ví hệ thống 100.000đ | 1. Khách A gọi 3.3 đặt sân 1, ngày T, 18:00 đến 19:00<br>2. Gọi 3.4 với đơn vừa tạo<br>3. Gọi 5.2 | Bước 1: `total_amount` 130.000đ, cọc 39.000đ<br>Bước 2: `DEPOSITED`, `deposit_amount_paid` 39.000đ, `remaining_amount_due_at_court` 91.000đ, `wallet_balance_remaining` 461.000đ. Ví hệ thống 139.000đ<br>Bước 3: có 1 giao dịch `DEPOSIT` 39.000đ, `balance_after` 461.000đ |
| COC-02 | Số dư đúng bằng tiền cọc | QĐ6 | Khách mới, Admin cấp 39.000đ | 1. Gọi 3.3 đặt sân 2, ngày T, 18:00 đến 19:00<br>2. Gọi 3.4 | Bước 2: `DEPOSITED`, ví còn 0đ |
| COC-03 | Số dư thiếu 1đ | QĐ4, QĐ6 | Khách mới, Admin cấp 38.999đ | 1. Gọi 3.3 đặt sân 2, ngày T, 19:00 đến 20:00<br>2. Gọi 3.4 | Bước 2: 402 `WALLET_INSUFFICIENT_BALANCE`<br>Đơn vẫn `PENDING_DEPOSIT`, ví vẫn 38.999đ, không có giao dịch `DEPOSIT` |
| COC-04 | Cọc đơn đã hết hạn giữ chỗ | QĐ7 | Khách A đã đăng nhập. Chỉ chạy bằng pytest | 1. Gọi 3.3 đặt sân 1, ngày T, 06:00 đến 07:00<br>2. Sửa DB: `hold_expires_at = NOW() - INTERVAL 1 MINUTE`<br>3. Gọi 3.4 | Bước 3: 400 `CANNOT_DEPOSIT_EXPIRED_BOOKING`. Ví A không đổi |
| COC-05 | Gửi cọc hai lần | QĐ6 | Khách A đã đăng nhập | 1. Gọi 3.3 đặt sân 1, ngày T, 13:00 đến 14:00 (100.000đ, cọc 30.000đ)<br>2. Gọi 3.4 hai lần liền | Lần 1: `DEPOSITED`, ví A giảm 30.000đ<br>Lần 2: bị từ chối, ví không giảm thêm<br>Chỉ có 1 giao dịch `DEPOSIT` cho đơn |
| COC-07 | Cọc đơn của người khác | QĐ7 | Khách A, Khách B đã đăng nhập | 1. Khách A gọi 3.3 đặt sân 1, ngày T, 11:00 đến 12:00<br>2. Khách B gọi 3.4 với đơn đó | 403 `AUTH_FORBIDDEN`. Ví B vẫn 200.000đ, đơn vẫn `PENDING_DEPOSIT` |
| COC-08 | Cọc đơn đã hủy | QĐ7 | Đơn `CANCELLED` sau DAT-02 | Khách A gọi 3.4 với đơn đó | 400 `CANNOT_DEPOSIT_EXPIRED_BOOKING`. Ví A không đổi |
| TRUNG-01 | Đặt khung đã được cọc | QĐ3 | Đơn seed id 1 | Khách A gọi 3.3 đặt sân 1, ngày mai, 08:00 đến 09:00 | 409 `SLOT_ALREADY_BOOKED`. Không tạo đơn, ví A vẫn 500.000đ |
| TRUNG-03 | Đơn nhiều khung, một khung trùng | QĐ3 | Đơn seed id 1 | 1. Khách A gọi 3.3 đặt sân 1, ngày mai, 07:00 đến 09:00 (2 khung)<br>2. Gọi 3.1 sân 1 ngày mai | Bước 1: 409 `SLOT_ALREADY_BOOKED`<br>Bước 2: khung 07:00 vẫn `AVAILABLE` |
| TRUNG-04 | Khung liền kề, khác sân | QĐ3 | Đơn seed id 1 | 1. Khách A gọi 3.3 đặt sân 1, ngày mai, 10:00 đến 11:00<br>2. Gọi 3.3 đặt sân 2, ngày mai, 08:00 đến 09:00 | Cả hai: 201 `PENDING_DEPOSIT` |
| VI-01 | Admin cấp tiền | QĐ6 | Admin đã đăng nhập | 1. Gọi 5.3 với `user_id` 6, `amount` 100.000<br>2. Khách B gọi 5.2 | Bước 1: ví B 300.000đ<br>Bước 2: có giao dịch `TOPUP` 100.000đ, `balance_after` 300.000đ, ghi người cấp là Admin |
| VI-02 | Số tiền cấp sai | QĐ6 | Admin đã đăng nhập | Gọi 5.3 với `user_id` 6, `amount` lần lượt 0, -1000, 1000.5 | Cả ba: 400 `DEPOSIT_AMOUNT_INVALID`. Ví B không đổi |
| VI-03 | Không phải Admin cấp tiền | QĐ6 | Khách A đã đăng nhập | Gọi 5.3 với `user_id` 5, `amount` 100.000 | 403 `AUTH_FORBIDDEN`. Ví A không đổi |
| VI-04 | Xem lịch sử giao dịch | QĐ6 | Khách B đã đăng nhập, seed vừa nạp | Gọi 5.2 | Có `TOPUP` 300.000đ và `DEPOSIT` 100.000đ của đơn 1. Không có giao dịch của ví khác. Lọc `type=DEPOSIT` chỉ còn 1 dòng |
| VI-06 | Admin tìm người dùng | | Admin, Khách A đã đăng nhập | 1. Admin gọi 5.4 với `search=customer.a`<br>2. Khách A gọi 5.4 | Bước 1: 1 kết quả, `id` 5, `balance` 500.000đ<br>Bước 2: 403 `AUTH_FORBIDDEN` |

Khung giờ đã dùng, để thêm ca mới không trùng: sân 1 ngày T dùng 06:00 đến 07:00, 11:00 đến 14:00, 18:00 đến 21:00. Sân 2 ngày T dùng 06:00 đến 07:00, 18:00 đến 21:00. Ngày mai dùng sân 1 từ 07:00 đến 11:00 và sân 2 từ 08:00 đến 09:00. Chạy vào thứ Hai thì ngày T chính là ngày mai, nên cùng một sân, khung giờ của hai ngày này không được chồng nhau.

## 7. Kịch bản lịch đặt, hủy, kết toán và ghép đội - Epic 3, 4, 6 (SCB-232)

Mục này ghi đủ dữ liệu, các bước và số tiền cho nhóm HUY, KT, VI-05, LICH, GHEP và DAT-07, DAT-08 (chủ sân đặt sân, SCB-254). Khuôn giống mục 6.

Endpoint, ngoài các endpoint ở mục 6:

| Mục | Endpoint | Việc |
| --- | --- | --- |
| 3.5 | `GET /bookings` | List đơn, lọc theo role và query `status`, `facility_id`, `court_id`, `from_date`, `to_date` |
| 3.6 | `GET /bookings/{id}` | Chi tiết đơn |
| 4.1 | `GET /bookings/{id}/cancel-preview` | Xem trước tiền hoàn |
| 4.2 | `POST /bookings/{id}/cancel` | Hủy đơn, sinh `REFUND`, `FORFEIT` |
| 4.3 | `POST /bookings/{id}/complete` | Chủ sân xác nhận hoàn tất, sinh `SETTLE` |
| 6.1 | `GET /team-posts?status=` | List bài ghép đội |
| 6.2 | `POST /team-posts` | Tạo bài từ đơn |
| 6.3 | `POST /team-posts/{id}/applications` | Ứng tuyển |
| 6.4 | `PATCH /team-posts/{id}/applications/{app_id}` | Chủ bài duyệt hoặc từ chối |
| 6.5 | `GET /team-posts/{id}/applications` | Chủ bài xem ứng viên. Chưa có trong `api-endpoints.md`, chờ SCB-192 |

Dữ liệu chung như mục 6, thêm:

| Dữ liệu | Giá trị |
| --- | --- |
| Ngày U | Thứ Ba sau ngày T (T + 7 ngày). Mục 7 chỉ đặt ngày U nên không trùng khung giờ của mục 6 |
| Giá ngày U | Khung 17:00 đến 21:00: 130.000đ, cọc 39.000đ. Khung khác: 100.000đ, cọc 30.000đ |
| Chủ sân cơ sở 2 | `owner2@scb.vn`, không quản lý sân 1, 2, 3 |
| Khách mới | Tạo trong ca bằng 1.1, email theo mã ca (ví dụ `huy01.<ngẫu nhiên>@scb.vn`), Admin cấp 100.000đ bằng 5.3. Postman dùng Khách A thay khách mới |
| Đổi giờ chơi | Ca cần mốc T−18h, T−6h hoặc giờ đã qua thì giả lập giờ hiện tại của API (pytest monkeypatch `now_vn`), không sửa `start_at`: CHECK `DATE(start_at) = play_date` và FK của `booking_slots` chặn việc dời ngày. Ca này chỉ chạy bằng pytest |

Mã lỗi 403 của 3.6 và 6.5 chưa có trong spec, tạm ghi `AUTH_FORBIDDEN` theo `api-conventions.md`. Gọi 3.5 với `limit` 100 để đơn cần tìm nằm trong trang đầu.

| Mã | Story | QĐ | Điều kiện trước | Các bước | Kết quả mong đợi |
| --- | --- | --- | --- | --- | --- |
| DAT-07 | Chủ sân đặt sân cơ sở khác | QĐ4, QĐ7 | Admin cấp 100.000đ cho Chủ sân cơ sở 2 (`user_id` 4) bằng 5.3 | 1. Chủ sân cơ sở 2 gọi 3.3 đặt sân 2, ngày U, 21:00 đến 22:00<br>2. Gọi 3.4 | Bước 1: 201, `PENDING_DEPOSIT`<br>Bước 2: `DEPOSITED`, `deposit_amount_paid` 30.000đ, ví chủ sân 2 giảm 30.000đ |
| DAT-08 | Chủ sân đặt sân cơ sở mình | QĐ7 | Chủ sân cơ sở 1 đã đăng nhập | Gọi 3.3 đặt sân 2, ngày U, 22:00 đến 23:00 | 400 `CANNOT_BOOK_OWN_FACILITY`. Không tạo đơn |
| HUY-01 | Hủy từ 24 giờ trở lên | QĐ5 | Khách mới | 1. Gọi 3.3 đặt sân 1, ngày U, 18:00 đến 19:00, rồi 3.4<br>2. Gọi 4.2<br>3. Gọi 3.1 sân 1 ngày U | Bước 2: `CANCELLED`, `refund_percentage` 80, `refunded_to_customer_wallet` 31.200đ, `compensated_to_facility_wallet` 7.800đ, `customer_new_wallet_balance` 92.200đ<br>Ví chủ sân 1 tăng 7.800đ, ví hệ thống giảm 39.000đ, có 1 `REFUND` và 1 `FORFEIT`<br>Bước 3: khung 18:00 là `AVAILABLE` |
| HUY-02 | Hủy từ 12 đến dưới 24 giờ | QĐ5 | Khách mới. Chỉ chạy bằng pytest | 1. Gọi 3.3 đặt sân 1, ngày U, 19:00 đến 20:00, rồi 3.4<br>2. Giả lập giờ hiện tại = `start_at` − 18 giờ<br>3. Gọi 4.2 | `refund_percentage` 50, hoàn 19.500đ, chủ sân nhận 19.500đ |
| HUY-03 | Hủy dưới 12 giờ | QĐ5 | Khách mới. Chỉ chạy bằng pytest | 1. Gọi 3.3 đặt sân 1, ngày U, 20:00 đến 21:00, rồi 3.4<br>2. Giả lập giờ hiện tại = `start_at` − 6 giờ<br>3. Gọi 4.2 | `refund_percentage` 0, không có `REFUND`<br>Chủ sân nhận 39.000đ qua 1 `FORFEIT`, ví khách vẫn 61.000đ |
| HUY-06 | Hủy đơn chưa cọc | QĐ5, QĐ7 | Khách A đã đăng nhập | 1. Gọi 3.3 đặt sân 2, ngày U, 10:00 đến 11:00<br>2. Gọi 4.2<br>3. Gọi 3.1 sân 2 ngày U | Bước 2: `CANCELLED`, hoàn 0đ, không có giao dịch ví gắn với đơn<br>Bước 3: khung 10:00 là `AVAILABLE` |
| HUY-07 | Hủy sau giờ bắt đầu | QĐ7 | Khách mới. Chỉ chạy bằng pytest | 1. Gọi 3.3 đặt sân 2, ngày U, 11:00 đến 12:00, rồi 3.4<br>2. Giả lập giờ hiện tại = `start_at` + 1 giờ<br>3. Gọi 4.2 | 400 `CANNOT_CANCEL_BOOKING`. Đơn vẫn `DEPOSITED`, ví không đổi |
| HUY-08 | Hủy hai lần | QĐ6 | Khách mới | 1. Gọi 3.3 đặt sân 2, ngày U, 12:00 đến 13:00, rồi 3.4<br>2. Gọi 4.2 hai lần liền | Lần 1: 200, hoàn 24.000đ<br>Lần 2: 400 `CANNOT_CANCEL_BOOKING`<br>Đơn chỉ có 1 `REFUND` và 1 `FORFEIT` |
| HUY-09 | Hủy đơn của người khác | QĐ7 | Khách A, Khách B đã đăng nhập | 1. Khách A gọi 3.3 đặt sân 2, ngày U, 13:00 đến 14:00<br>2. Khách B gọi 4.2 với đơn đó | 403 `AUTH_FORBIDDEN`. Đơn vẫn `PENDING_DEPOSIT` |
| HUY-10 | Hủy đơn đã hoàn tất | QĐ7 | Khách mới. Chỉ chạy bằng pytest | 1. Gọi 3.3 đặt sân 2, ngày U, 14:00 đến 15:00, rồi 3.4<br>2. Giả lập giờ hiện tại = `start_at` + 1 giờ, chủ sân cơ sở 1 gọi 4.3<br>3. Giả lập giờ hiện tại = `start_at` − 30 giờ<br>4. Khách gọi 4.2 | Bước 4: 400 `CANNOT_CANCEL_BOOKING`. Đơn vẫn `COMPLETED`, không có `REFUND` |
| HUY-11 | Xem trước bằng hoàn thực tế | QĐ5 | Khách mới | 1. Gọi 3.3 đặt sân 2, ngày U, 15:00 đến 16:00, rồi 3.4<br>2. Gọi 4.1<br>3. Gọi 4.2 | Bước 2: `refund_percentage` 80, `refund_amount_to_player` 24.000đ, `penalty_amount_to_facility` 6.000đ<br>Bước 3: `refunded_to_customer_wallet` 24.000đ, `compensated_to_facility_wallet` 6.000đ |
| KT-01 | Kết toán sau giờ chơi | QĐ6, QĐ7 | Khách mới. Chỉ chạy bằng pytest | 1. Gọi 3.3 đặt sân 2, ngày U, 18:00 đến 19:00, rồi 3.4<br>2. Giả lập giờ hiện tại = `start_at` + 1 giờ<br>3. Chủ sân cơ sở 1 gọi 4.3 | 200, `COMPLETED`, `settled_deposit_amount` 39.000đ, `transaction_type` `SETTLE`<br>Ví chủ sân 1 tăng 39.000đ, ví hệ thống giảm 39.000đ, có 1 `SETTLE` |
| KT-02 | Kết toán trước giờ chơi | QĐ7 | Khách mới | 1. Gọi 3.3 đặt sân 2, ngày U, 19:00 đến 20:00, rồi 3.4<br>2. Chủ sân cơ sở 1 gọi 4.3 | 400 `CANNOT_SETTLE_BEFORE_START`. Đơn vẫn `DEPOSITED` |
| KT-03 | Đơn chưa cọc hoặc đã hủy | QĐ7 | Khách A đã đăng nhập. Chỉ chạy bằng pytest | 1. Khách A gọi 3.3 đặt sân 2, ngày U, 16:00 đến 17:00 (đơn a) và 17:00 đến 18:00 (đơn b)<br>2. Sửa DB: `hold_expires_at = NOW() - INTERVAL 1 MINUTE` cho đơn b, Admin gọi 3.7<br>3. Giả lập giờ hiện tại = `start_at` + 1 giờ cho từng đơn<br>4. Chủ sân cơ sở 1 gọi 4.3 với từng đơn | Cả hai: 400 `CANNOT_SETTLE_BOOKING`. Không có `SETTLE`, ví chủ sân 1 không đổi |
| KT-04 | Kết toán hai lần | QĐ6 | Khách mới. Chỉ chạy bằng pytest | 1. Gọi 3.3 đặt sân 2, ngày U, 20:00 đến 21:00, rồi 3.4<br>2. Giả lập giờ hiện tại = `start_at` + 1 giờ<br>3. Chủ sân cơ sở 1 gọi 4.3 hai lần liền | Lần 1: 200<br>Lần 2: 400 `CANNOT_SETTLE_BOOKING`<br>Đơn chỉ có 1 `SETTLE`, ví chủ sân 1 chỉ tăng 39.000đ |
| KT-05 | Chủ sân khác kết toán | QĐ7 | Khách mới. Chỉ chạy bằng pytest | 1. Gọi 3.3 đặt sân 1, ngày U, 21:00 đến 22:00, rồi 3.4<br>2. Giả lập giờ hiện tại = `start_at` + 1 giờ<br>3. Chủ sân cơ sở 2 gọi 4.3 | 403 `AUTH_FORBIDDEN`. Đơn vẫn `DEPOSITED`, không có `SETTLE` |
| VI-05 | Tổng tiền không đổi | QĐ6 | Khách mới. Chỉ chạy bằng pytest | 1. Ghi tổng `balance` của mọi ví<br>2. Gọi 3.3 đặt sân 1, ngày U, 06:00 đến 07:00, 3.4, rồi 4.2<br>3. Gọi 3.3 đặt sân 1, ngày U, 07:00 đến 08:00, 3.4. Giả lập giờ hiện tại = `start_at` + 1 giờ. Chủ sân cơ sở 1 gọi 4.3<br>4. Ghi lại tổng `balance` | Tổng bước 4 bằng tổng bước 1<br>Mỗi ví: `balance` bằng tổng tiền vào trừ tổng tiền ra trong `wallet_transactions` |
| LICH-01 | Khách xem lịch của mình | QĐ7 | Khách A đã đăng nhập | 1. Gọi 3.3 đặt sân 1, ngày U, 08:00 đến 09:00<br>2. Gọi 3.5 với `from_date` và `to_date` là ngày U<br>3. Gọi 3.5 với `from_date` và `to_date` là ngày mai | Bước 2: có đơn bước 1<br>Bước 3: không có đơn seed id 1 (của Khách B) |
| LICH-02 | Chủ sân xem lịch cơ sở mình | QĐ7 | Chủ sân cơ sở 1, cơ sở 2 đã đăng nhập | 1. Chủ sân cơ sở 1 gọi 3.5 với `from_date` và `to_date` là ngày mai<br>2. Chủ sân cơ sở 2 gọi 3.5, cùng ngày | Bước 1: có đơn seed id 1, mọi đơn có `facility_id` 1<br>Bước 2: không có đơn nào `facility_id` 1 |
| LICH-03 | Admin xem mọi lịch | QĐ7 | Admin đã đăng nhập | Gọi 3.5 với `court_id` 1, `from_date` và `to_date` là ngày mai | Có đơn seed id 1 (của Khách B) |
| LICH-04 | Lọc theo trạng thái và ngày | | Khách A đã đăng nhập | 1. Gọi 3.3 đặt sân 3, ngày U, 08:00 đến 09:00<br>2. Gọi 3.5 với `status` `PENDING_DEPOSIT`, `from_date` và `to_date` là ngày U<br>3. Gọi 3.5 với `status` `DEPOSITED`, cùng ngày | Bước 2: có đơn bước 1, mọi đơn là `PENDING_DEPOSIT` và `play_date` là ngày U<br>Bước 3: không có đơn bước 1 |
| LICH-05 | Xem chi tiết đơn | QĐ2 | Khách A đã đăng nhập | 1. Gọi 3.3 đặt sân 1, ngày U, 17:00 đến 18:00<br>2. Gọi 3.6 | `slots` có 1 khung, `multiplier` 1,30, `final_price` 130.000đ<br>`pricing_summary`: `total_amount` 130.000đ, `deposit_amount` 39.000đ, `remaining_amount_due_at_court` 91.000đ |
| LICH-06 | Xem chi tiết đơn không thuộc quyền | QĐ7 | Khách A, Chủ sân cơ sở 2 đã đăng nhập | 1. Khách A gọi 3.6 với đơn seed id 1<br>2. Chủ sân cơ sở 2 gọi 3.6 với đơn seed id 1 | Cả hai: 403 `AUTH_FORBIDDEN` |
| LICH-07 | Chưa đăng nhập | QĐ7 | Không gửi `Authorization` | Gọi 3.5 | 401 `AUTH_UNAUTHORIZED` |
| GHEP-01 | Tạo bài từ đơn đã cọc | | Khách mới | 1. Gọi 3.3 đặt sân 1, ngày U, 09:00 đến 10:00, rồi 3.4<br>2. Gọi 6.2 với `players_needed` 2<br>3. Gọi 6.1 với `status` `OPEN` | Bước 2: 201, `status` `OPEN`<br>Bước 3: có bài bước 2 |
| GHEP-02 | Tạo bài từ đơn chưa cọc | | Khách A đã đăng nhập | 1. Gọi 3.3 đặt sân 1, ngày U, 10:00 đến 11:00<br>2. Gọi 6.2 với đơn đó | 400 `BOOKING_NOT_DEPOSITED`. Không tạo bài |
| GHEP-03 | Tạo bài từ đơn của người khác | QĐ7 | Khách A đã đăng nhập | Gọi 6.2 với đơn seed id 1 (của Khách B) | 403 `AUTH_FORBIDDEN`. Không tạo bài |
| GHEP-04 | Ứng tuyển và xem ứng viên | | Khách mới, Khách B | 1. Khách mới gọi 3.3 đặt sân 1, ngày U, 11:00 đến 12:00, 3.4, rồi 6.2<br>2. Khách B gọi 6.3<br>3. Khách mới gọi 6.5 | Bước 2: 201, `status` `PENDING`<br>Bước 3: có đơn ứng tuyển của Khách B |
| GHEP-05 | Tự ứng tuyển | | Khách mới | 1. Gọi 3.3 đặt sân 1, ngày U, 12:00 đến 13:00, 3.4, rồi 6.2<br>2. Gọi 6.3 vào bài của mình | 400 `CANNOT_APPLY_OWN_POST` |
| GHEP-06 | Ứng tuyển trùng | | Khách mới, Khách B | 1. Khách mới gọi 3.3 đặt sân 1, ngày U, 13:00 đến 14:00, 3.4, rồi 6.2<br>2. Khách B gọi 6.3 hai lần liền | Lần 2: 409 `APPLICATION_ALREADY_EXISTS`. Bài chỉ có 1 đơn ứng tuyển |
| GHEP-07 | Duyệt đủ người thì đóng bài | | Khách mới, Khách A, Khách B | 1. Khách mới gọi 3.3 đặt sân 1, ngày U, 14:00 đến 15:00, 3.4, rồi 6.2 với `players_needed` 1<br>2. Khách B gọi 6.3<br>3. Khách mới gọi 6.4 với `status` `ACCEPTED`<br>4. Khách A gọi 6.3 | Bước 3: 200, `ACCEPTED`. Bài chuyển `CLOSED`<br>Bước 4: 400 `TEAM_POST_CLOSED` |
| GHEP-08 | Người khác duyệt hoặc xem ứng viên | QĐ7 | Khách mới, Khách A, Khách B | 1. Khách mới gọi 3.3 đặt sân 1, ngày U, 15:00 đến 16:00, 3.4, rồi 6.2<br>2. Khách B gọi 6.3<br>3. Khách A gọi 6.4 với `status` `ACCEPTED` cho đơn của Khách B<br>4. Khách A gọi 6.5 | Bước 3, 4: 403 `AUTH_FORBIDDEN`. Đơn của Khách B vẫn `PENDING` |
| GHEP-09 | Hủy đơn thì đóng bài | QĐ5 | Khách mới, Khách B | 1. Khách mới gọi 3.3 đặt sân 1, ngày U, 16:00 đến 17:00, 3.4, rồi 6.2<br>2. Khách B gọi 6.3<br>3. Khách mới gọi 4.2<br>4. Gọi 6.1 với `status` `CANCELLED` | Bước 4: có bài, `status` `CANCELLED`<br>Đơn ứng tuyển của Khách B chuyển `REJECTED` |

Khung giờ đã dùng ngày U: sân 1 từ 06:00 đến 22:00, sân 2 từ 10:00 đến 23:00, sân 3 từ 08:00 đến 09:00.

## 8. Kịch bản Admin, đánh giá sân và ảnh (SCB-321)

Mục này ghi đủ dữ liệu, các bước và số tiền cho nhóm ADM, REV, UP theo hợp đồng SCB-277. Khuôn giống mục 6, 7.

Endpoint, ngoài các endpoint ở mục 6, 7:

| Mục | Endpoint | Việc |
| --- | --- | --- |
| 1.3 | `GET /auth/me` | Hồ sơ, có `avatar_url` |
| 2.1 | `GET /facilities` | List cơ sở, có `avg_rating`, `review_count` |
| 2.2 | `GET /facilities/{id}` | Chi tiết cơ sở, có `avg_rating`, `review_count`, `photos` |
| 2.6 | `GET /courts/{id}` | Chi tiết sân, có `photos` |
| 2.14 | `GET /facilities/{id}/reviews` | Danh sách đánh giá của cơ sở, mới nhất trước |
| 3.8 | `POST /bookings/{id}/review` | Chủ đơn đánh giá đơn `COMPLETED` |
| 5.3 | `POST /admin/wallet-topups` | Luật mới: chỉ cấp cho `customer`, `owner`, từ 1 đến 50.000.000đ mỗi lần |
| 5.5 | `GET /admin/transactions` | Admin xem mọi giao dịch, lọc `user_id`, `type`, `from_date`, `to_date` |
| 5.6 | `GET /admin/dashboard` | Số liệu tổng quan |
| 7.1 | `PUT /users/me/avatar` | Tải hoặc thay ảnh đại diện |
| 7.2 | `POST /facilities/{id}/photos` | Thêm ảnh cơ sở, tối đa 10 |
| 7.3 | `DELETE /facilities/{id}/photos/{photo_id}` | Xóa ảnh cơ sở |
| 7.4 | `POST /courts/{id}/photos` | Thêm ảnh sân con, tối đa 5 |
| 7.5 | `DELETE /courts/{id}/photos/{photo_id}` | Xóa ảnh sân con |

Dữ liệu chung như mục 6, 7, thêm:

| Dữ liệu | Giá trị |
| --- | --- |
| Ngày V | Thứ Ba sau ngày U (T + 14 ngày). Mục 8 chỉ đặt ngày V nên không trùng khung giờ của mục 6, 7 |
| Giá ngày V | Sân 1, sân 2 khung trước 17:00: 100.000đ, cọc 30.000đ. Sân 4 khung trước 17:00: 200.000đ, cọc 60.000đ |
| Khách C, Khách D | `customer.c@scb.vn` (id 7), `customer.d@scb.vn` (id 8) từ seed S4. Đơn 3 của C `DEPOSITED`, đơn 4 của D `COMPLETED`, đơn 5 của D `CANCELLED`, cả ba ở sân 2. Seed S5 thêm đơn 6 của C `COMPLETED` ở sân 2 |
| Seed S5 | Đơn 4 đã có đánh giá 5 sao, đơn 6 chưa có. Cơ sở 1 có 2 ảnh, sân 1 và sân 2 mỗi sân 1 ảnh. Cơ sở 2, sân 4, sân 5 chưa có đánh giá và ảnh |
| Chủ sân cơ sở 2 | `owner2@scb.vn` (id 4), quản lý cơ sở 2 gồm sân 4, sân 5 |
| Khách mới, chủ sân mới | Đăng ký trong ca bằng 1.1 (OTP `123456`), email theo mã ca (ví dụ `adm01.<ngẫu nhiên>@scb.vn`), ví 0đ. Chủ sân mới gửi `role` `owner`. Postman cũng đăng ký tài khoản mới như pytest |
| Đổi giờ chơi | Như mục 7. Ca cần kết toán (4.3) thì giả lập giờ hiện tại, chỉ chạy bằng pytest |
| R2 | pytest thay client R2 bằng bản giả giữ object trong bộ nhớ, không gọi R2 thật. Postman nhóm UP cần backend có cấu hình R2 thật (`R2_*` trong `backend/.env`) |

pytest tự tạo các tệp ảnh lúc chạy. Postman dùng `anh.png`, `gia.png` trong `docs/postman-export/files/`:

| Tệp | Nội dung |
| --- | --- |
| `anh.png`, `anh.jpg`, `anh.webp` | Ảnh PNG, JPEG, WebP hợp lệ 1×1 |
| `anh.gif` | Ảnh GIF hợp lệ 1×1, loại không hỗ trợ |
| `gia.png` | Tệp văn bản đổi đuôi `.png`, gửi `Content-Type: image/png` |
| `vua.jpg` | JPEG hợp lệ, đúng 5.242.880 byte |
| `lon.jpg` | JPEG hợp lệ, 5.242.881 byte |

| Mã | Story | QĐ | Điều kiện trước | Các bước | Kết quả mong đợi |
| --- | --- | --- | --- | --- | --- |
| ADM-01 | Cấp tiền cho khách | QĐ6 | Khách mới, Admin đã đăng nhập | 1. Admin gọi 5.3 với `user_id` của khách mới, `amount` 200.000<br>2. Khách mới gọi 5.1<br>3. Admin gọi 5.5 với `user_id` của khách mới | Bước 1: 200, `granted_amount` 200.000đ, `new_balance` 200.000đ<br>Bước 2: `balance` 200.000đ<br>Bước 3: 1 dòng `TOPUP`, `amount` 200.000đ, `balance_after` 200.000đ, `created_by` 2, `related_booking_id` null |
| ADM-02 | Cấp cho chủ sân mức tối đa | QĐ6 | Chủ sân mới | 1. Admin gọi 5.3 với `user_id` của chủ sân mới, `amount` 50.000.000<br>2. Chủ sân mới gọi 5.1 | Bước 1: 200, `new_balance` 50.000.000đ<br>Bước 2: `balance` 50.000.000đ |
| ADM-03 | Cấp cho admin hoặc tài khoản hệ thống | QĐ6 | Admin đã đăng nhập. Ghi lại `meta.total` của 5.5 `type=TOPUP` và `held_deposit_amount` của 5.6 | 1. Admin gọi 5.3 với `user_id` 2 (chính admin), `amount` 200.000<br>2. Admin gọi 5.3 với `user_id` 1 (tài khoản hệ thống), `amount` 200.000<br>3. Gọi lại 5.5 `type=TOPUP` và 5.6 | Bước 1, 2: 422 `TOPUP_TARGET_INVALID`<br>Bước 3: `meta.total` và `held_deposit_amount` không đổi. 5.5 với `user_id` 2 trả `data: []` |
| ADM-04 | Cấp vượt mức tối đa | QĐ6 | Khách mới | 1. Admin gọi 5.3 với `amount` 50.000.001<br>2. Khách mới gọi 5.1 | Bước 1: 422 `TOPUP_AMOUNT_TOO_LARGE`<br>Bước 2: `balance` 0đ. 5.5 với `user_id` của khách mới trả `data: []` |
| ADM-05 | Admin xem giao dịch | QĐ6 | Khách mới, Admin cấp 100.000đ bằng 5.3 | 1. Khách mới gọi 3.3 đặt sân 1, ngày V, 06:00 đến 07:00, rồi 3.4<br>2. Admin gọi 5.5 với `user_id` của khách mới<br>3. Gọi như bước 2, thêm `type=TOPUP`<br>4. Gọi như bước 2, thêm `from_date` và `to_date` là hôm nay (giờ VN)<br>5. Gọi như bước 2, thêm `from_date` và `to_date` là hôm qua<br>6. Gọi 5.5 với `from_date` là hôm nay, `to_date` là hôm qua<br>7. Gọi 5.5 với `user_id` của khách mới, `limit` 1, `page` 1 rồi `page` 2 | Bước 2: 2 dòng, mới nhất trước. Dòng 1 `DEPOSIT` 30.000đ, `balance_after` 70.000đ, `related_booking_id` là đơn bước 1, `created_by` null. Dòng 2 `TOPUP` 100.000đ, `balance_after` 100.000đ, `created_by` 2<br>Bước 3: chỉ còn dòng `TOPUP`<br>Bước 4: đủ 2 dòng<br>Bước 5: 200, `data: []`, `meta.total` 0, `meta.total_pages` 0<br>Bước 6: 400 `INVALID_REQUEST`<br>Bước 7: trang 1 chỉ có dòng `DEPOSIT`, trang 2 chỉ có dòng `TOPUP`, hai `id` khác nhau. Cả hai trang `meta.total` 2, `meta.total_pages` 2 |
| ADM-06 | Vai trò khác xem giao dịch, dashboard | QĐ7 | Khách A, Chủ sân cơ sở 1 đã đăng nhập | 1. Khách A gọi 5.5 và 5.6<br>2. Chủ sân cơ sở 1 gọi 5.5 và 5.6<br>3. Gọi 5.6 không gửi `Authorization` | Bước 1, 2: 403 `AUTH_FORBIDDEN`<br>Bước 3: 401 `AUTH_UNAUTHORIZED` |
| ADM-07 | Dashboard | QĐ6 | Admin đã đăng nhập | 1. Admin gọi 5.6, ghi lại số liệu<br>2. Đăng ký khách mới, Admin cấp 100.000đ bằng 5.3<br>3. Admin gọi 5.6<br>4. Khách mới gọi 3.3 đặt sân 1, ngày V, 07:00 đến 08:00, rồi 3.4<br>5. Admin gọi 5.6 | Bước 1: 200. `daily_transactions` có 7 ngày, `date` tăng dần, ngày cuối là hôm nay (giờ VN). `bookings_by_status` đủ 4 trạng thái. `users_by_role.admin` 1<br>Bước 3 so với bước 1: `users_by_role.customer` tăng 1, `total_topup_amount` tăng 100.000đ, ngày hôm nay `transaction_count` tăng 1 và `total_amount` tăng 100.000đ, `held_deposit_amount` không đổi<br>Bước 5 so với bước 3: `held_deposit_amount` tăng 30.000đ, `bookings_by_status.DEPOSITED` tăng 1, ngày hôm nay `transaction_count` tăng 1 và `total_amount` tăng 30.000đ, `total_topup_amount` không đổi |
| REV-01 | Chủ đơn đánh giá đơn đã hoàn tất | | Khách C đã đăng nhập. Đơn seed 6 (S5) của Khách C `COMPLETED`, chưa có đánh giá | 1. Gọi 3.8 với đơn 6, `rating` 5, `comment` "Sân sạch, ánh sáng tốt."<br>2. Gọi 3.6 với đơn 6<br>3. Gọi 2.14 với cơ sở 1 | Bước 1: 201, `booking_id` 6, `rating` 5, có `created_at`<br>Bước 2: `review.rating` 5, `review.comment` như bước 1<br>Bước 3: có đánh giá bước 1, `reviewer_name` "Vũ Khách C" |
| REV-02 | Đánh giá đơn chưa hoàn tất | | Khách C, Khách D đã đăng nhập | 1. Khách C gọi 3.8 với đơn seed 3 (`DEPOSITED`), `rating` 4<br>2. Khách D gọi 3.8 với đơn seed 5 (`CANCELLED`), `rating` 4 | Cả hai: 400 `BOOKING_NOT_COMPLETED`. 3.6 của hai đơn trả `review` null |
| REV-03 | Đánh giá lần 2 | | Khách mới, Admin cấp 100.000đ. Chỉ chạy bằng pytest | 1. Gọi 3.3 đặt sân 2, ngày V, 06:00 đến 07:00, rồi 3.4<br>2. Giả lập giờ hiện tại = `start_at` + 1 giờ, chủ sân cơ sở 1 gọi 4.3<br>3. Gọi 3.8 với `rating` 4<br>4. Gọi 3.8 lần nữa với `rating` 1 | Bước 3: 201<br>Bước 4: 409 `REVIEW_ALREADY_EXISTS`<br>3.6 vẫn trả `review.rating` 4 |
| REV-04 | `rating` sai | | Khách mới, Admin cấp 100.000đ. Chỉ chạy bằng pytest | 1. Gọi 3.3 đặt sân 2, ngày V, 07:00 đến 08:00, rồi 3.4<br>2. Giả lập giờ hiện tại = `start_at` + 1 giờ, chủ sân cơ sở 1 gọi 4.3<br>3. Gọi 3.8 lần lượt với `rating` 0, 6, 4.5, 5.0, "5", true, null<br>4. Gọi 3.8 không có `rating`<br>5. Gọi 3.6 | Bước 3: cả bảy 422 `RATING_INVALID`<br>Bước 4: 422 `VALIDATION_ERROR`<br>Bước 5: `review` null |
| REV-05 | Điểm trung bình của cơ sở | | Chưa ca nào đánh giá cơ sở 2. Khách mới, Admin cấp 300.000đ. Chỉ chạy bằng pytest | 1. Gọi 2.2 cơ sở 2<br>2. Gọi 3.3 đặt sân 4, ngày V, 07:00 đến 08:00 (đơn a) và 08:00 đến 09:00 (đơn b), sân 5, ngày V, 07:00 đến 08:00 (đơn c) và 08:00 đến 09:00 (đơn d), mỗi đơn gọi 3.4<br>3. Giả lập giờ hiện tại = 10:00 ngày V, chủ sân cơ sở 2 gọi 4.3 cho cả 4 đơn<br>4. Gọi 3.8: đơn a `rating` 5, đơn b `rating` 4<br>5. Gọi 2.2 cơ sở 2<br>6. Gọi 3.8: đơn c `rating` 4, đơn d `rating` 4<br>7. Gọi 2.2 cơ sở 2, 2.1 và 2.14 cơ sở 2 | Bước 1: `avg_rating` null, `review_count` 0<br>Bước 2: mỗi đơn cọc 60.000đ (giá sân 5 như sân 4)<br>Bước 5: `avg_rating` 4.5, `review_count` 2<br>Bước 7: 2.2 có `avg_rating` 4.3 ((5 + 4 + 4 + 4) / 4 = 4,25, làm tròn lên), `review_count` 4. Cơ sở 2 trong 2.1 có cùng hai số này. 2.14 có 4 dòng, `meta.total` 4, thứ tự đơn d, đơn c, đơn b, đơn a |
| REV-06 | Người không phải chủ đơn đánh giá | | Khách mới, Admin cấp 100.000đ. Khách C, chủ sân cơ sở 1, chủ sân cơ sở 2 đã đăng nhập. Chỉ chạy bằng pytest | 1. Khách mới gọi 3.3 đặt sân 2, ngày V, 08:00 đến 09:00, rồi 3.4<br>2. Giả lập giờ hiện tại = `start_at` + 1 giờ, chủ sân cơ sở 1 gọi 4.3<br>3. Khách C gọi 3.8 với đơn bước 1, `rating` 5<br>4. Chủ sân cơ sở 1 (chủ cơ sở của đơn) gọi 3.8 như bước 3<br>5. Chủ sân cơ sở 2 gọi 3.8 như bước 3<br>6. Khách mới gọi 3.6 với đơn bước 1 | Bước 3, 4, 5: 403 `AUTH_FORBIDDEN`<br>Bước 6: `review` null |
| UP-01 | Ảnh đại diện | | Khách mới | 1. Gọi 1.3<br>2. Gọi 7.1 với `anh.png`<br>3. Gọi 1.3<br>4. Gọi 7.1 với `anh.webp` | Bước 1: `avatar_url` null<br>Bước 2: 200, `avatar_url` là URL HTTPS<br>Bước 3: `avatar_url` bằng URL bước 2<br>Bước 4: 200, URL khác bước 2. R2 giả lập không còn object của bước 2 |
| UP-02 | Thêm, xóa ảnh cơ sở và sân con | | Chủ sân cơ sở 2 và chủ sân cơ sở 1 đã đăng nhập, cơ sở 2 chưa có ảnh | 1. Chủ sân cơ sở 2 gọi 7.2 cơ sở 2 với `anh.png`, rồi với `anh.jpg`<br>2. Gọi 2.2 cơ sở 2<br>3. Gọi 7.3 xóa ảnh `anh.png`, rồi 2.2<br>4. Gọi 7.3 xóa ảnh `anh.jpg`, rồi 2.2<br>5. Chủ sân cơ sở 1 gọi 7.4 sân 1 với `anh.jpg`, rồi 2.6 sân 1<br>6. Gọi 7.5 xóa ảnh bước 5, rồi 2.6 | Bước 1: cả hai 201, `facility_id` 2. Ảnh đầu `is_primary` true, `sort_order` 0. Ảnh sau `is_primary` false, `sort_order` 1<br>Bước 2: `photos` có hai ảnh bước 1 theo đúng thứ tự<br>Bước 3: 200, `photos` chỉ còn ảnh `anh.jpg`, nay `is_primary` true, `sort_order` vẫn 1. R2 giả lập không còn object ảnh đã xóa<br>Bước 4: 200, `photos` rỗng, R2 giả lập không còn object<br>Bước 5: 201, `court_id` 1, `photos` của 2.6 có ảnh mới (sân 1 đã có 1 ảnh seed S5)<br>Bước 6: 200, `photos` không còn ảnh đó, R2 giả lập không còn object |
| UP-03 | Sai loại tệp | | Chủ sân cơ sở 1 đã đăng nhập, ghi lại số ảnh của cơ sở 1 bằng 2.2. Khách mới | 1. Chủ sân gọi 7.2 cơ sở 1 với `gia.png`<br>2. Chủ sân gọi 7.2 cơ sở 1 với `anh.gif`<br>3. Khách mới gọi 7.1 với `gia.png` | Cả ba: 415 `FILE_TYPE_INVALID`<br>Số ảnh cơ sở 1 không đổi, `avatar_url` của khách mới vẫn null, R2 giả lập không nhận object nào |
| UP-04 | Quá dung lượng | | Chủ sân cơ sở 1 đã đăng nhập, sân 3 chưa có ảnh | 1. Gọi 7.4 sân 3 với `lon.jpg`<br>2. Gọi 7.4 sân 3 với `vua.jpg` | Bước 1: 413 `FILE_TOO_LARGE`, không lưu<br>Bước 2: 201. 2.6 sân 3 có đúng 1 ảnh |
| UP-05 | Quá số ảnh | | Chủ sân cơ sở 2 đã đăng nhập, cơ sở 2 và sân 4 chưa có ảnh | 1. Gọi 7.2 cơ sở 2 với `anh.png` 10 lần<br>2. Gọi 7.2 lần thứ 11<br>3. Gọi 7.4 sân 4 với `anh.png` 5 lần<br>4. Gọi 7.4 lần thứ 6 | Bước 1, 3: mỗi lần 201<br>Bước 2: 409 `PHOTO_LIMIT_REACHED`, 2.2 cơ sở 2 có 10 ảnh<br>Bước 4: 409 `PHOTO_LIMIT_REACHED`, 2.6 sân 4 có 5 ảnh |
| UP-06 | Chủ cơ sở khác | QĐ7 | Chủ sân cơ sở 1, chủ sân cơ sở 2, Khách A đã đăng nhập | 1. Chủ sân cơ sở 1 gọi 7.2 cơ sở 1 với `anh.png` (ảnh p1)<br>2. Chủ sân cơ sở 2 gọi 7.2 cơ sở 1, 7.4 sân 1 và 7.3 xóa ảnh p1<br>3. Khách A gọi 7.2 cơ sở 1<br>4. Chủ sân cơ sở 2 gọi 7.4 sân 5 với `anh.png` (ảnh p2). Chủ sân cơ sở 1 gọi 7.5 với sân 1 và `photo_id` của p2 | Bước 2, 3: 403 `AUTH_FORBIDDEN`. 2.2 cơ sở 1 vẫn có ảnh p1<br>Bước 4: 404 `RESOURCE_NOT_FOUND`. 2.6 sân 5 vẫn có ảnh p2 |

Khung giờ đã dùng ngày V: sân 1 từ 06:00 đến 08:00, sân 2 từ 06:00 đến 08:00, sân 4 từ 07:00 đến 10:00.
