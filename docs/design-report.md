### ĐẠI HỌC KHOA HỌC TỰ NHIÊN TP HCM

### KHOA CÔNG NGHỆ THÔNG TIN

### BỘ MÔN CÔNG NGHỆ PHẦN MỀM

**NHẬP MÔN CÔNG NGHỆ PHẦN MỀM**

## Tài liệu thiết kế (Design Report)

**Đề tài:** Hệ thống Quản lý và Đặt sân Thể thao

**Nhóm:** 6

**MỤC LỤC**

- [1 Bảng đánh giá thành viên](#1-bảng-đánh-giá-thành-viên)
- [2 Mô hình quan niệm](#2-mô-hình-quan-niệm)
- [3 Thiết kế kiến trúc](#3-thiết-kế-kiến-trúc)
  - [3.1 Kiến trúc tổng thể](#31-kiến-trúc-tổng-thể)
  - [3.2 Cây phân rã hệ thống](#32-cây-phân-rã-hệ-thống)
  - [3.3 Triển khai](#33-triển-khai)
  - [3.4 Luồng xử lý tiêu biểu](#34-luồng-xử-lý-tiêu-biểu)
  - [3.5 Điểm đặc biệt trong kiến trúc](#35-điểm-đặc-biệt-trong-kiến-trúc)
- [4 Thiết kế dữ liệu](#4-thiết-kế-dữ-liệu)
  - [4.1 Sơ đồ dữ liệu](#41-sơ-đồ-dữ-liệu)
  - [4.2 Đặc tả dữ liệu](#42-đặc-tả-dữ-liệu)
- [5 Thiết kế giao diện](#5-thiết-kế-giao-diện)

# 1 Bảng đánh giá thành viên

| **MSSV** | **Họ Tên** | **% đóng góp (tối đa 100%)** |
| --- | --- | --- |
| 24120307 | Vòng Sau Hậu | 100% |
| 24120264 | Nguyễn Huỳnh Gia Bảo | 100% |
| 24120230 | Dương Danh Toàn | 100% |
| 24120278 | Võ Văn Khánh Đăng | 100% |
| 24120236 | Bùi Đặng Khả Tuân | 100% |

# 2 Mô hình quan niệm

Mô hình EER chỉ gồm các thực thể nghiệp vụ. Thuộc tính gạch chân là khóa, thuộc tính trong ngoặc nhọn là thuộc tính đa trị. Kiểu dữ liệu và khóa ngoại nằm ở mục 4.

```mermaid
%% fig: images/d01-mo-hinh-quan-niem.svg
%% Hình: Mô hình quan niệm (EER) của hệ thống đặt sân
erDiagram
  NGUOI_DUNG ||--|| VI : co
  VI ||--o{ GIAO_DICH_VI : ghi
  ADMIN |o--o{ GIAO_DICH_VI : cap_tien
  GIAO_DICH_VI }o--o| DON_DAT_SAN : lien_quan
  CHU_SAN ||--o{ CO_SO : so_huu
  KHACH_HANG ||--o{ DON_DAT_SAN : dat
  KHACH_HANG }o--o{ BAI_GHEP_DOI : dang_ky
  DON_DAT_SAN ||--o{ BAI_GHEP_DOI : mo
  DON_DAT_SAN ||--o| DANH_GIA : co
  CO_SO ||--o{ QUY_TAC_GIA : ap_dung
  QUY_TAC_GIA }o--o| NGAY_LE : theo
  CO_SO ||--o{ SAN_CON : gom
  SAN_CON }o--|| MON_THE_THAO : thuoc
  SAN_CON }o--o{ KHUNG_GIO : mo_ban
  DON_DAT_SAN }o--|| SAN_CON : thuoc
  DON_DAT_SAN }o--o{ KHUNG_GIO : giu
  DON_DAT_SAN }o--o{ DICH_VU : kem
  CO_SO ||--o{ DICH_VU : cung_cap
```

| Thực thể | Ý nghĩa | Use case |
| --- | --- | --- |
| Người dùng | Tài khoản đăng nhập bằng email. Chuyên biệt hóa chồng lấp thành Khách hàng, Chủ sân, Admin: một người có thể giữ nhiều vai trò. Chủ sân cũng đặt sân của cơ sở khác và ghép đội như khách hàng. | U001–U004 |
| Ví | Mỗi người dùng có đúng một ví. Hệ thống có thêm một ví riêng giữ tiền cọc. Số dư không âm (QĐ6). | U019 |
| Giao dịch ví | Một lần tiền chuyển giữa hai ví, loại `TOPUP`, `DEPOSIT`, `REFUND`, `FORFEIT` hoặc `SETTLE`. Chỉ giao dịch `TOPUP` có Admin cấp tiền. | U016–U020 |
| Cơ sở | Một cụm sân của chủ sân, có địa chỉ, tọa độ, giờ mở cửa. | U005, U011 |
| Sân con | Một sân cụ thể trong cơ sở, thuộc một môn. | U006, U007 |
| Môn thể thao | Cầu lông, pickleball, bóng đá mini. | U011 |
| Khung giờ | Đơn vị thời gian nhỏ nhất bán được. | U012 |
| Quy tắc giá | Hệ số giờ cao điểm, cuối tuần, ngày lễ của một cơ sở (QĐ1). | U008 |
| Ngày lễ | Danh mục ngày lễ dùng chung, do Admin quản lý. | U009 |
| Dịch vụ | Dịch vụ đi kèm của cơ sở: thuê vợt, nước, bóng. | U010 |
| Đơn đặt sân | Một lần đặt của khách cho một sân con trong một ngày, đi qua các trạng thái ở QĐ7. Chủ sân không đặt được sân của cơ sở mình. | U013–U018, U021 |
| Đánh giá | Số sao và bình luận cho một đơn đã hoàn tất. | FR-29 |
| Bài ghép đội | Bài tìm đồng đội gắn với một đơn đã cọc. Một đơn có thể có nhiều bài theo thời gian, nhưng chỉ một bài đang mở. | FR-26–FR-28 |

Bốn quan hệ nhiều-nhiều có thuộc tính riêng nên tách thành bảng ở mục 4:

| Quan hệ | Thuộc tính | Bảng |
| --- | --- | --- |
| Sân con mở bán Khung giờ | giá cơ sở | `court_slots` |
| Đơn đặt sân giữ Khung giờ | giá cuối, hệ số | `booking_slots` |
| Đơn đặt sân kèm Dịch vụ | số lượng, thành tiền | `booking_services` |
| Khách hàng đăng ký Bài ghép đội | trạng thái | `team_post_applications` |

# 3 Thiết kế kiến trúc

#### 3.1 Kiến trúc tổng thể

Hệ thống theo mô hình client-server, phía server chia tầng. Giao diện React chạy trong trình duyệt, chỉ hiển thị và gọi REST API. Mọi quy định về giá, cọc, hoàn cọc chạy ở tầng nghiệp vụ của Backend (FastAPI). CSDL MariaDB giữ thêm một lớp ràng buộc để dữ liệu không sai kể cả khi có lỗi ở code.

```mermaid
%% fig: images/d02-kien-truc-phan-tang.svg
%% Hình: Kiến trúc phân tầng
flowchart TB
  FE["Giao diện React SPA"] -->|HTTP · JSON · JWT| API["API FastAPI /api/v1"]
  API --> BL["Nghiệp vụ: core, services, worker"]
  BL --> DB[("MariaDB")]
  FE -.-> OSM["OpenStreetMap"]
  BL -.-> BR["Brevo"]
```

| Tầng | Thư mục | Nhiệm vụ |
| --- | --- | --- |
| Giao diện | `frontend/src/pages`, `layouts`, `context`, `services` | Trang theo vai trò, giữ phiên đăng nhập, gọi API qua một lớp `services` duy nhất |
| API | `backend/app/api` | Định tuyến `/api/v1`, xác thực JWT, kiểm quyền theo vai trò, kiểm dữ liệu vào |
| Nghiệp vụ | `backend/app/core`, `backend/app/services` | Tính giá và cọc, OTP, chuyển tiền giữa các ví, nhả giữ chỗ hết hạn |
| Dữ liệu | `backend/app/models`, `database/migrations` | Ánh xạ bảng, transaction, ràng buộc và trigger trong CSDL |

#### 3.2 Cây phân rã hệ thống

```mermaid
%% fig: images/d03-cay-phan-ra.svg
%% Hình: Cây phân rã hệ thống
flowchart LR
  SYS["Hệ thống đặt sân"] --> FE["Giao diện web"] & API["Dịch vụ API"] & DB["Cơ sở dữ liệu"] & EXT["Dịch vụ ngoài"]
  FE --> FE1["Trang khách hàng"] & FE2["Trang chủ sân"] & FE3["Trang Admin"] & FE4["Dùng chung"]
  API --> A1["Xác thực và phân quyền"] & A2["Sân và bảng giá"] & A3["Đặt sân và giữ chỗ"] & A4["Ví và dòng tiền"] & A5["Hủy, kết toán, ghép đội"]
  DB --> D1["Tài khoản và ví"] & D2["Cơ sở, sân và giá"] & D3["Đặt sân"] & D4["Ghép đội, đánh giá, OTP"]
  EXT --> E1["Brevo"] & E2["OpenStreetMap"]
```

| Module | Nhiệm vụ | Use case |
| --- | --- | --- |
| Trang khách hàng | Tìm sân, xem lịch trống, xác nhận đặt, đặt cọc, xem lịch đặt, hủy, ghép đội | U011–U017, FR-26–FR-28 |
| Trang chủ sân | Quản lý cơ sở, sân con, giờ mở cửa, bảng giá, dịch vụ, lịch đặt theo ngày | U005–U008, U010, U015, U018 |
| Trang Admin | Cấp tiền vào ví, danh mục ngày lễ | U009, U020 |
| Dùng chung | Đăng ký có OTP, đăng nhập, hồ sơ, ví, chặn trang theo vai trò | U001–U004, U019 |
| Xác thực và phân quyền | Đăng ký, OTP, đăng nhập, cấp JWT, kiểm vai trò và quyền sở hữu | U001–U004 |
| Sân và bảng giá | Cơ sở, sân con, khung giờ, quy tắc giá, ngày lễ, dịch vụ | U005–U012 |
| Đặt sân và giữ chỗ | Tính giá, tạo đơn, giữ chỗ 10 phút, đặt cọc, nhả giữ chỗ hết hạn | U013, U014, U016, U021 |
| Ví và dòng tiền | Số dư, lịch sử giao dịch, Admin cấp tiền | U019, U020 |
| Hủy, kết toán, ghép đội | Xem đơn, hủy và hoàn cọc, kết toán cho chủ sân, bài ghép đội | U015, U017, U018, FR-26–FR-28 |

#### 3.3 Triển khai

```mermaid
%% fig: images/d04-trien-khai.svg
%% Hình: Sơ đồ triển khai
flowchart LR
  B["Trình duyệt"] -->|HTTP :26008| P["python main.py: API, giao diện đã build, tiến trình nền"]
  P -->|TCP| DB[("MariaDB 10.11")]
  P -->|HTTPS| BR["Brevo"]
  B -->|HTTPS| OSM["OpenStreetMap"]
```

- Một tiến trình Python trên hosting Pterodactyl phục vụ cả API lẫn giao diện đã build, nên trình duyệt chỉ gọi một địa chỉ. Môi trường dev chạy HTTP. Bản chính thức ở Sprint 5 chạy HTTPS theo NFR-05 của PA02.
- Mỗi PR vào `dev` chạy GitHub Actions: kiểm tra code, unit test trên SQLite, test kịch bản trên MariaDB, build giao diện.
- Khi `dev` được cập nhật, CircleCI build giao diện thành `dist.zip`, đưa lên GitHub Release `dev-latest` rồi khởi động lại server. Lúc khởi động, server tải bản giao diện mới.

#### 3.4 Luồng xử lý tiêu biểu

Mục này mô tả luồng đặt cọc, thao tác vừa trừ tiền ví vừa đổi trạng thái đơn.

```mermaid
%% fig: images/d05-tuan-tu-dat-coc.svg
%% Hình: Tuần tự đặt cọc 30% bằng ví
sequenceDiagram
  participant FE as Trình duyệt
  participant API as API đặt cọc
  participant WS as wallet_service
  participant DB as MariaDB
  participant BR as Brevo
  FE->>API: POST /bookings/{id}/deposit
  API->>WS: lock_wallets(ví khách, ví hệ thống)
  WS->>DB: SELECT … FOR UPDATE
  API->>DB: UPDATE đơn sang DEPOSITED nếu còn hạn
  API->>WS: transfer(DEPOSIT, tiền cọc)
  WS->>DB: trừ, cộng ví, ghi giao dịch
  API->>DB: COMMIT
  API-->>FE: 200, số dư còn lại
  API--)BR: email xác nhận (chạy nền)
```

- Hai ví luôn được khóa theo `id` tăng dần, nên hai giao dịch chạy cùng lúc không khóa chéo nhau.
- Trạng thái đơn chỉ đổi khi đơn còn `PENDING_DEPOSIT` và còn hạn giữ chỗ. Bấm cọc hai lần thì lần sau không đổi được dòng nào và bị từ chối.
- Email gửi sau khi commit. Gửi lỗi không làm hỏng đơn đã cọc.

#### 3.5 Điểm đặc biệt trong kiến trúc

**Mẫu kiến trúc**

| Tên | Mô tả | Dùng ở đâu | Ưu điểm | Nhược điểm |
| --- | --- | --- | --- | --- |
| Client-server | Trình duyệt gửi yêu cầu, một server xử lý và trả JSON | Toàn hệ thống | Quy định về tiền nằm một chỗ trên server | Server là điểm lỗi duy nhất |
| Kiến trúc phân tầng | Mỗi tầng chỉ gọi tầng ngay dưới | Giao diện, API, nghiệp vụ, dữ liệu | Đổi giao diện không ảnh hưởng nghiệp vụ; kiểm quyền tập trung ở tầng API | Một số endpoint vẫn chứa nghiệp vụ, ví dụ `bookings.py` |
| MVC phía giao diện | Trang React vừa hiển thị vừa xử lý thao tác; `services/` lấy dữ liệu qua API; `context` giữ phiên | `frontend/src` | Trang không gọi thẳng axios, đổi API chỉ sửa một chỗ | Trang lớn dễ dồn nhiều trạng thái |
| Repository (dữ liệu dùng chung) | Mọi module đọc ghi chung một CSDL | MariaDB | Transaction trải nhiều bảng được, ví dụ trừ ví và đổi trạng thái đơn | Đổi lược đồ ảnh hưởng nhiều module |

**Kỹ thuật thiết kế**

| Tên | Vấn đề | Giải pháp | Hệ quả |
| --- | --- | --- | --- |
| Dependency Injection | Endpoint nào cũng cần phiên CSDL, người dùng hiện tại, quyền | `Depends(get_db)`, `get_current_user`, `require_role`, `get_facility_for_owner` | Kiểm quyền viết một lần; test thay được CSDL bằng SQLite |
| DTO | Dữ liệu vào cần kiểm trước khi chạm CSDL | Lược đồ Pydantic trong `schemas/` | Dữ liệu sai bị trả 422 với mã lỗi chung |
| Khuôn phản hồi chung | Giao diện cần một dạng lỗi duy nhất | `BusinessException` và bộ xử lý lỗi tập trung trả `{success, error{code, message}}` | Giao diện hiển thị lỗi theo `code` |
| Khóa bi quan có thứ tự | Hai yêu cầu cùng sửa một ví | `lock_wallets` khóa `FOR UPDATE` theo `id` tăng dần | Không mất cập nhật, không khóa chéo |
| Ràng buộc chống đặt trùng | Hai khách đặt cùng khung giờ cùng lúc | Khóa duy nhất `uq_no_double_booking` trên cột sinh `active_key` | Chỉ một đơn thắng, đơn kia nhận 409 (QĐ3) |
| Sổ giao dịch chỉ ghi thêm | Lịch sử tiền không được sửa | Trigger chặn sửa, xóa; mỗi đơn có tối đa một giao dịch mỗi loại | Đối soát được số dư (QĐ6) |
| Tiến trình nền | Đơn quá hạn giữ chỗ chiếm khung giờ | Vòng lặp nền 60 giây và nhả lười khi tạo đơn | Khung giờ được nhả kể cả khi tiến trình nền trễ |
| Giao diện không tự tính tiền | Hai nơi tính dễ lệch nhau | Giao diện chỉ hiển thị số từ API tính giá | Mọi số tiền khớp QĐ1–QĐ5 |

# 4 Thiết kế dữ liệu

#### 4.1 Sơ đồ dữ liệu

CSDL MariaDB 10.11 gồm 25 bảng, tạo bằng các file migration `database/migrations/V1` đến `V5`. Tất cả dùng InnoDB, bảng mã `utf8mb4`. Mọi khóa ngoại đặt `ON DELETE RESTRICT`, nghĩa là không xóa được bản ghi cha khi còn bản ghi con. Số tiền lưu kiểu `BIGINT`, đơn vị đồng. Các cột `created_at` và thời hạn OTP lưu UTC. Các mốc nghiệp vụ của đơn (`start_at`, `hold_expires_at`, `cancelled_at`, `released_at`) lưu giờ Việt Nam, và API đổi sang UTC khi trả về.

![Sơ đồ dữ liệu 25 bảng (vẽ bằng dbdiagram.io từ docs/images/d06-erd.dbml)](images/d06-erd.jpg)

Ngoài phần kiểm ở Backend, CSDL tự chặn dữ liệu sai bằng các ràng buộc và trigger sau:

| Ràng buộc hoặc trigger | Bảng | Tác dụng | Quy định |
| --- | --- | --- | --- |
| `uq_no_double_booking` | `booking_slots` | Mỗi sân, mỗi ngày, mỗi khung giờ chỉ có một slot đang giữ. Slot đã nhả có `active_key` NULL nên không chặn người sau đặt lại. | QĐ3 |
| `fk_bs_court_slot` | `booking_slots` | Chỉ đặt được khung giờ mà sân có mở bán trong `court_slots`. | QĐ3 |
| `fk_bs_booking` | `booking_slots` | Khóa ngoại ghép `(booking_id, court_id, play_date)`: slot phải cùng sân, cùng ngày với đơn. | |
| `chk_bookings_total`, `chk_bookings_deposit` | `bookings` | Tổng tiền = tiền sân + tiền dịch vụ; tiền cọc = tổng tiền × phần trăm cọc, làm tròn xuống. | QĐ2, QĐ4 |
| `chk_bs_final_price`, `chk_pricing_multiplier` | `booking_slots`, `pricing_rules` | Giá cuối = giá cơ sở × hệ số; hệ số của quy tắc giá từ 1,20 đến 1,50. | QĐ1 |
| `chk_wallets_balance` | `wallets` | Số dư không âm. | QĐ6 |
| `uq_one_tx_per_booking_type` | `wallet_transactions` | Mỗi đơn có tối đa một giao dịch mỗi loại, nên không hoàn cọc hai lần. | QĐ5, QĐ6 |
| `chk_wt_shape` | `wallet_transactions` | `TOPUP` không có ví nguồn và phải ghi Admin cấp; các loại khác phải có ví nguồn và đơn liên quan. | QĐ6 |
| `uq_one_system_user` | `users` | Chỉ có đúng một tài khoản hệ thống giữ tiền cọc. | QĐ6 |
| `trg_bookings_status_check` | `bookings` | Chỉ cho đổi `PENDING_DEPOSIT` sang `DEPOSITED` hoặc `CANCELLED`, và `DEPOSITED` sang `COMPLETED` hoặc `CANCELLED`. | QĐ7 |
| `trg_bookings_no_delete`, `trg_booking_slots_no_delete` | `bookings`, `booking_slots` | Không xóa cứng đơn và slot. Hủy đơn chỉ đổi trạng thái. | QĐ7 |
| `trg_wallet_transactions_no_delete`, `trg_wallet_transactions_no_update` | `wallet_transactions` | Sổ giao dịch chỉ ghi thêm, không sửa, không xóa. | QĐ6 |
| `trg_courts_after_insert` | `courts` | Tạo sân xong thì tự sinh `court_slots` cho mọi khung giờ nằm trong giờ mở cửa của sân, giá 0. | |
| `trg_courts_check_times_*`, `trg_facilities_check_courts_update`, `trg_court_schedules_check_*` | `courts`, `facilities`, `court_schedules` | Giờ mở cửa lồng nhau: lịch ngày nằm trong giờ sân, giờ sân nằm trong giờ cơ sở. | |

#### 4.2 Đặc tả dữ liệu

Cột Ràng buộc dùng ký hiệu: PK là khóa chính, FK là khóa ngoại, UQ là duy nhất, NN là không được rỗng.

**Nhóm A. Tài khoản và ví**

##### users - Người dùng

| Thuộc tính | Kiểu | Ràng buộc | Diễn giải |
| --- | --- | --- | --- |
| `id` | BIGINT | PK, tự tăng | Mã người dùng |
| `name` | VARCHAR(255) | NN | Họ tên |
| `email` | VARCHAR(255) | NN, UQ | Email đăng nhập |
| `phone` | VARCHAR(20) | NN, UQ | Số điện thoại |
| `password_hash` | VARCHAR(255) | NN | Mật khẩu đã băm bằng bcrypt |
| `is_active` | BOOLEAN | NN, mặc định true | Tài khoản còn hoạt động |
| `is_system` | BOOLEAN | NN, mặc định false | Tài khoản hệ thống giữ tiền cọc |
| `avatar_url` | VARCHAR(512) | | Ảnh đại diện |
| `system_key` | TINYINT | Cột sinh, UQ | Bằng 1 khi `is_system` đúng, còn lại NULL. Nhờ vậy chỉ có một tài khoản hệ thống |

##### roles - Vai trò

| Thuộc tính | Kiểu | Ràng buộc | Diễn giải |
| --- | --- | --- | --- |
| `id` | INT | PK, tự tăng | Mã vai trò |
| `name` | VARCHAR(50) | NN, UQ | `CUSTOMER`, `OWNER` hoặc `ADMIN` |
| `description` | VARCHAR(255) | | Mô tả |

##### user_roles - Vai trò của người dùng

| Thuộc tính | Kiểu | Ràng buộc | Diễn giải |
| --- | --- | --- | --- |
| `user_id` | BIGINT | PK, FK → `users` | Người dùng |
| `role_id` | INT | PK, FK → `roles` | Vai trò. Một người có thể giữ nhiều vai trò |
| `granted_at` | DATETIME | NN, mặc định lúc thêm | Thời điểm cấp vai trò |

##### wallets - Ví

| Thuộc tính | Kiểu | Ràng buộc | Diễn giải |
| --- | --- | --- | --- |
| `id` | BIGINT | PK, tự tăng | Mã ví |
| `user_id` | BIGINT | NN, UQ, FK → `users` | Chủ ví. Mỗi người đúng một ví |
| `balance` | BIGINT | NN, mặc định 0, ≥ 0 | Số dư hiện tại |

##### wallet_transactions - Giao dịch ví

| Thuộc tính | Kiểu | Ràng buộc | Diễn giải |
| --- | --- | --- | --- |
| `id` | BIGINT | PK, tự tăng | Mã giao dịch |
| `from_wallet_id` | BIGINT | FK → `wallets`, khác `to_wallet_id` | Ví bị trừ. NULL khi Admin cấp tiền |
| `to_wallet_id` | BIGINT | NN, FK → `wallets` | Ví được cộng |
| `type` | ENUM | NN | `TOPUP` Admin cấp tiền; `DEPOSIT` khách đặt cọc vào ví hệ thống; `REFUND` hoàn cọc cho khách; `FORFEIT` phần cọc không hoàn chuyển cho chủ sân; `SETTLE` kết toán cọc cho chủ sân |
| `amount` | BIGINT | NN, > 0 | Số tiền |
| `balance_after` | BIGINT | NN | Số dư ví được cộng sau giao dịch, dùng để đối soát |
| `related_booking_id` | BIGINT | FK → `bookings`, UQ cùng `type` | Đơn liên quan. NULL với `TOPUP` |
| `created_by` | BIGINT | FK → `users` | Admin thực hiện, chỉ có với `TOPUP` |
| `created_at` | DATETIME | NN, mặc định lúc thêm | Thời điểm giao dịch |

**Nhóm B. Cơ sở, sân và giá**

##### facilities - Cơ sở

| Thuộc tính | Kiểu | Ràng buộc | Diễn giải |
| --- | --- | --- | --- |
| `id` | BIGINT | PK, tự tăng | Mã cơ sở |
| `owner_id` | BIGINT | NN, FK → `users` | Chủ sân |
| `name` | VARCHAR(255) | NN | Tên cơ sở |
| `address` | VARCHAR(500) | NN | Địa chỉ |
| `city` | VARCHAR(100) | NN | Tỉnh, thành phố |
| `district` | VARCHAR(100) | | Quận, huyện |
| `latitude`, `longitude` | DECIMAL(10,7) | | Tọa độ để hiện trên bản đồ |
| `open_time`, `close_time` | TIME | NN, mở < đóng | Giờ mở cửa chung |
| `description` | TEXT | | Mô tả |
| `slot_duration_minutes` | INT | NN, mặc định 60 | Thời lượng một ca đặt |
| `is_active` | BOOLEAN | NN, mặc định true | Cơ sở còn hoạt động |

##### facility_amenities - Tiện ích

| Thuộc tính | Kiểu | Ràng buộc | Diễn giải |
| --- | --- | --- | --- |
| `facility_id` | BIGINT | PK, FK → `facilities` | Cơ sở |
| `amenity_code` | VARCHAR(50) | PK | Mã tiện ích, ví dụ chỗ gửi xe, phòng thay đồ |

##### facility_photos - Ảnh cơ sở

| Thuộc tính | Kiểu | Ràng buộc | Diễn giải |
| --- | --- | --- | --- |
| `id` | BIGINT | PK, tự tăng | Mã ảnh |
| `facility_id` | BIGINT | NN, FK → `facilities` | Cơ sở |
| `url` | VARCHAR(512) | NN | Đường dẫn ảnh |
| `is_primary` | BOOLEAN | NN, mặc định false | Ảnh đại diện |
| `sort_order` | INT | NN, mặc định 0 | Thứ tự hiển thị |

##### facility_schedules - Giờ mở cửa cơ sở theo thứ

| Thuộc tính | Kiểu | Ràng buộc | Diễn giải |
| --- | --- | --- | --- |
| `facility_id` | BIGINT | PK, FK → `facilities` | Cơ sở |
| `day_of_week` | TINYINT | PK, 1–7 | Thứ trong tuần, 1 là thứ Hai, 7 là Chủ nhật |
| `open_time`, `close_time` | TIME | NN, mở < đóng | Giờ mở cửa ngày đó |
| `is_active` | BOOLEAN | NN, mặc định true | Ngày đó có mở cửa |

##### courts - Sân con

| Thuộc tính | Kiểu | Ràng buộc | Diễn giải |
| --- | --- | --- | --- |
| `id` | BIGINT | PK, tự tăng | Mã sân |
| `facility_id` | BIGINT | NN, FK → `facilities` | Cơ sở chứa sân |
| `sport_id` | INT | NN, FK → `sports` | Môn thể thao |
| `name` | VARCHAR(255) | NN | Tên sân, ví dụ Sân 1 |
| `court_type` | VARCHAR(50) | | Loại mặt sân |
| `environment` | ENUM | NN | `INDOOR` trong nhà, `OUTDOOR` ngoài trời |
| `open_time`, `close_time` | TIME | NN, mở < đóng, nằm trong giờ cơ sở | Giờ mở cửa của sân |
| `is_active` | BOOLEAN | NN, mặc định true | Sân còn nhận đặt |

##### court_photos - Ảnh sân

| Thuộc tính | Kiểu | Ràng buộc | Diễn giải |
| --- | --- | --- | --- |
| `id` | BIGINT | PK, tự tăng | Mã ảnh |
| `court_id` | BIGINT | NN, FK → `courts` | Sân |
| `url` | VARCHAR(512) | NN | Đường dẫn ảnh |
| `is_primary` | BOOLEAN | NN, mặc định false | Ảnh đại diện |
| `sort_order` | INT | NN, mặc định 0 | Thứ tự hiển thị |

##### court_schedules - Giờ mở cửa sân theo thứ

| Thuộc tính | Kiểu | Ràng buộc | Diễn giải |
| --- | --- | --- | --- |
| `court_id` | BIGINT | PK, FK → `courts` | Sân |
| `day_of_week` | TINYINT | PK, 1–7 | Thứ trong tuần, 1 là thứ Hai |
| `open_time`, `close_time` | TIME | NN, mở < đóng, nằm trong giờ sân | Giờ mở cửa ngày đó |
| `is_active` | BOOLEAN | NN, mặc định true | Ngày đó sân có mở |

##### sports - Môn thể thao

| Thuộc tính | Kiểu | Ràng buộc | Diễn giải |
| --- | --- | --- | --- |
| `id` | INT | PK, tự tăng | Mã môn |
| `name` | VARCHAR(100) | NN, UQ | Tên môn |
| `icon_url` | VARCHAR(512) | | Biểu tượng |

##### time_slots - Khung giờ

| Thuộc tính | Kiểu | Ràng buộc | Diễn giải |
| --- | --- | --- | --- |
| `id` | INT | PK, tự tăng | Mã khung giờ |
| `start_time` | TIME | NN, UQ | Giờ bắt đầu |
| `end_time` | TIME | NN, > `start_time` | Giờ kết thúc |
| `duration_minutes` | INT | NN | Độ dài (phút) |
| `label` | VARCHAR(50) | | Nhãn hiển thị, ví dụ 18:00–19:00 |

##### court_slots - Khung giờ mở bán của sân

| Thuộc tính | Kiểu | Ràng buộc | Diễn giải |
| --- | --- | --- | --- |
| `id` | BIGINT | PK, tự tăng | Mã |
| `court_id` | BIGINT | NN, FK → `courts`, UQ cùng `time_slot_id` | Sân |
| `time_slot_id` | INT | NN, FK → `time_slots` | Khung giờ |
| `base_price` | BIGINT | NN, ≥ 0 | Giá cơ sở của khung giờ này |
| `is_active` | BOOLEAN | NN, mặc định true | Còn mở bán |
| `lock_reason` | VARCHAR(255) | | Lý do khóa, ví dụ bảo trì |

##### holidays - Ngày lễ

| Thuộc tính | Kiểu | Ràng buộc | Diễn giải |
| --- | --- | --- | --- |
| `id` | INT | PK, tự tăng | Mã ngày lễ |
| `name` | VARCHAR(255) | NN | Tên ngày lễ |
| `holiday_date` | DATE | NN, UQ | Ngày |
| `recurring_yearly` | BOOLEAN | NN, mặc định false | Lặp lại hằng năm theo ngày và tháng |

##### pricing_rules - Quy tắc giá

| Thuộc tính | Kiểu | Ràng buộc | Diễn giải |
| --- | --- | --- | --- |
| `id` | INT | PK, tự tăng | Mã quy tắc |
| `name` | VARCHAR(255) | NN | Tên, ví dụ Giờ cao điểm tối |
| `rule_type` | ENUM | NN | `PEAK_HOUR`, `WEEKEND` hoặc `HOLIDAY` |
| `multiplier` | DECIMAL(4,2) | NN, 1,20–1,50 | Hệ số nhân giá (QĐ1) |
| `applies_to_facility_id` | BIGINT | FK → `facilities` | Cơ sở áp dụng. NULL là áp dụng cho mọi cơ sở |
| `start_time`, `end_time` | TIME | Chỉ có với `PEAK_HOUR` | Khoảng giờ cao điểm |
| `day_of_week` | TINYINT | Chỉ có với `WEEKEND`, 1–7 | Thứ áp dụng |
| `holiday_id` | INT | FK → `holidays`, chỉ có với `HOLIDAY` | Ngày lễ áp dụng |

##### services - Dịch vụ đi kèm

| Thuộc tính | Kiểu | Ràng buộc | Diễn giải |
| --- | --- | --- | --- |
| `id` | INT | PK, tự tăng | Mã dịch vụ |
| `facility_id` | BIGINT | NN, FK → `facilities` | Cơ sở cung cấp |
| `name` | VARCHAR(255) | NN | Tên, ví dụ Thuê vợt |
| `unit_price` | BIGINT | NN, mặc định 0, ≥ 0 | Đơn giá |
| `unit` | VARCHAR(50) | | Đơn vị tính, ví dụ chai, giờ |
| `is_active` | BOOLEAN | NN, mặc định true | Còn bán |

**Nhóm C. Đặt sân**

##### bookings - Đơn đặt sân

| Thuộc tính | Kiểu | Ràng buộc | Diễn giải |
| --- | --- | --- | --- |
| `id` | BIGINT | PK, tự tăng | Mã đơn |
| `booking_code` | VARCHAR(20) | UQ | Mã đơn hiển thị cho khách |
| `user_id` | BIGINT | NN, FK → `users` | Khách đặt |
| `court_id` | BIGINT | NN, FK → `courts` | Sân |
| `play_date` | DATE | NN, bằng ngày của `start_at` | Ngày chơi |
| `start_at` | DATETIME | NN | Giờ bắt đầu chơi theo giờ Việt Nam, làm mốc tính hoàn cọc (QĐ5) |
| `status` | ENUM | NN, mặc định `PENDING_DEPOSIT` | `PENDING_DEPOSIT`, `DEPOSITED`, `COMPLETED`, `CANCELLED` (QĐ7) |
| `subtotal` | BIGINT | NN, ≥ 0 | Tiền sân sau hệ số |
| `service_total` | BIGINT | NN, ≥ 0 | Tiền dịch vụ |
| `total_amount` | BIGINT | NN, = `subtotal` + `service_total` | Tổng tiền (QĐ2) |
| `deposit_percent` | TINYINT | NN, 1–100 | Phần trăm cọc lúc đặt, hiện là 30 |
| `deposit_amount` | BIGINT | NN, = tổng × phần trăm, làm tròn xuống | Tiền cọc (QĐ4) |
| `hold_expires_at` | DATETIME | | Hạn giữ chỗ theo giờ Việt Nam: 10 phút sau khi tạo đơn, nhưng không quá giờ chơi |
| `cancelled_at` | DATETIME | Có khi và chỉ khi `CANCELLED` | Thời điểm hủy, giờ Việt Nam |
| `cancel_reason` | TEXT | | Lý do hủy |
| `created_at` | DATETIME | NN, mặc định lúc thêm | Thời điểm tạo đơn |

##### booking_slots - Khung giờ của đơn

| Thuộc tính | Kiểu | Ràng buộc | Diễn giải |
| --- | --- | --- | --- |
| `id` | BIGINT | PK, tự tăng | Mã |
| `booking_id` | BIGINT | NN, FK ghép → `bookings` | Đơn |
| `court_id`, `play_date` | BIGINT, DATE | NN, khớp với đơn | Sân và ngày, chép từ đơn để kiểm trùng |
| `time_slot_id` | INT | NN, FK ghép (`court_id`, `time_slot_id`) → `court_slots` | Khung giờ |
| `base_price` | BIGINT | NN, ≥ 0 | Giá cơ sở lúc đặt |
| `multiplier` | DECIMAL(4,2) | NN, mặc định 1,00, 1,00–1,50 | Hệ số đã áp dụng |
| `final_price` | BIGINT | NN, = giá cơ sở × hệ số, làm tròn | Giá cuối của khung giờ |
| `released_at` | DATETIME | | Thời điểm nhả khung giờ (giờ Việt Nam), khi đơn bị hủy hoặc hết hạn giữ chỗ |
| `active_key` | TINYINT | Cột sinh | 1 khi chưa nhả, NULL khi đã nhả. Thuộc khóa `uq_no_double_booking` |

##### booking_services - Dịch vụ của đơn

| Thuộc tính | Kiểu | Ràng buộc | Diễn giải |
| --- | --- | --- | --- |
| `id` | BIGINT | PK, tự tăng | Mã |
| `booking_id` | BIGINT | NN, FK → `bookings` | Đơn |
| `service_id` | INT | NN, FK → `services` | Dịch vụ |
| `quantity` | INT | NN, ≥ 1 | Số lượng |
| `unit_price` | BIGINT | NN, ≥ 0 | Đơn giá lúc đặt |
| `total_price` | BIGINT | NN, = số lượng × đơn giá | Thành tiền |

**Nhóm D. Ghép đội và đánh giá**

##### team_posts - Bài ghép đội

| Thuộc tính | Kiểu | Ràng buộc | Diễn giải |
| --- | --- | --- | --- |
| `id` | BIGINT | PK, tự tăng | Mã bài |
| `user_id` | BIGINT | NN, FK → `users` | Người đăng |
| `booking_id` | BIGINT | NN, FK → `bookings` | Đơn đã đặt dùng để ghép. Một đơn có nhiều bài theo thời gian, Backend chỉ cho một bài `OPEN` (lỗi 409 `TEAM_POST_ALREADY_EXISTS`) |
| `title` | VARCHAR(500) | NN | Tiêu đề |
| `players_needed` | INT | NN, ≥ 1 | Số người cần thêm |
| `status` | ENUM | NN, mặc định `OPEN` | `OPEN`, `CLOSED`, `CANCELLED` |
| `created_at` | DATETIME | NN, mặc định lúc thêm | Thời điểm đăng. Có chỉ mục (`status`, `created_at`) để lọc bài đang mở |

##### team_post_applications - Đăng ký ghép đội

| Thuộc tính | Kiểu | Ràng buộc | Diễn giải |
| --- | --- | --- | --- |
| `id` | BIGINT | PK, tự tăng | Mã |
| `post_id` | BIGINT | NN, FK → `team_posts`, UQ cùng `user_id` | Bài ghép đội. Mỗi người có một bản ghi cho mỗi bài. Đơn `REJECTED` được gửi lại khi bài còn mở: bản ghi cũ được dùng lại và đặt về `PENDING` |
| `user_id` | BIGINT | NN, FK → `users` | Người đăng ký |
| `status` | ENUM | NN, mặc định `PENDING` | `PENDING`, `ACCEPTED`, `REJECTED` |
| `message` | TEXT | | Lời nhắn |
| `created_at` | DATETIME | NN, mặc định lúc thêm | Thời điểm đăng ký |

##### reviews - Đánh giá

| Thuộc tính | Kiểu | Ràng buộc | Diễn giải |
| --- | --- | --- | --- |
| `id` | BIGINT | PK, tự tăng | Mã |
| `booking_id` | BIGINT | NN, UQ, FK → `bookings` | Đơn được đánh giá. Mỗi đơn một đánh giá |
| `rating` | TINYINT | NN, 1–5 | Số sao |
| `comment` | TEXT | | Bình luận |
| `created_at` | DATETIME | NN, mặc định lúc thêm | Thời điểm đánh giá |

**Nhóm E. Xác thực email**

##### email_otps - Mã OTP

| Thuộc tính | Kiểu | Ràng buộc | Diễn giải |
| --- | --- | --- | --- |
| `id` | BIGINT | PK, tự tăng | Mã |
| `email` | VARCHAR(255) | NN, UQ cùng `purpose` | Email nhận mã. Gửi mã mới thì ghi đè dòng cũ |
| `purpose` | ENUM | NN | `REGISTER` đăng ký, `RESET_PASSWORD` đặt lại mật khẩu |
| `code_hash` | VARCHAR(255) | NN | Mã OTP đã băm HMAC-SHA256, không lưu mã gốc |
| `expires_at` | DATETIME | NN | Hết hạn sau 5 phút |
| `attempts` | INT | NN, mặc định 0, ≥ 0 | Số lần nhập sai, tối đa 5 |
| `consumed_at` | DATETIME | | Thời điểm mã đã dùng |
| `created_at` | DATETIME | NN, mặc định lúc thêm | Thời điểm gửi, dùng để chặn gửi lại trong 60 giây |

# 5 Thiết kế giao diện

Wireframe 17 màn hình `P01` đến `P17` nằm ở mục 5 của tài liệu phân tích (PA02). Từ wireframe, nhóm làm bản mẫu giao diện hoàn chỉnh `docs/ui-prototype`: một app React chạy bằng dữ liệu mẫu, không gọi API. Giao diện thật trong `frontend/` lấy bố cục, thành phần và CSS từ bản mẫu này (SCB-243), còn dữ liệu và số tiền lấy từ API. Ảnh ở mục 5.3 chụp từ giao diện thật ngày 05/12/2026, chạy với dữ liệu seed, gồm các PR giao diện SCB-247, SCB-266, SCB-274 và SCB-227 sắp merge vào `dev`.

#### 5.1 Luồng màn hình

```mermaid
%% fig: images/d07-luong-man-hinh.svg
%% Hình: Luồng màn hình theo vai trò
flowchart LR
  P01["P01 Đăng ký"] --> P02["P02 Đăng nhập"]
  P02 --> P03["P03 Tìm sân"] --> P04["P04 Chi tiết sân"] --> P05["P05 Xác nhận, đặt cọc"] --> P06["P06 Kết quả"] --> P07["P07 Lịch đặt của tôi"] --> P08["P08 Hủy đặt sân"]
  P02 --> P10["P10 Cơ sở của tôi"] --> P11["P11, P12 Sửa cơ sở, sân con"]
  P02 --> P16["P16 Cấp tiền"] --> P17["P17 Giao dịch ví"]
```

Sau khi đăng nhập, giao diện mở nhóm trang theo vai trò. Khách hàng đi theo một đường thẳng từ tìm sân tới đặt cọc. Ví mở từ thanh trên cùng. Trang của chủ sân và Admin mở từ menu bên trái. Trang chặn theo vai trò (`RequireAuth`, `RequireRole`): vào trang không đúng vai trò thì chuyển sang `/unauthorized`.

#### 5.2 Hệ thống giao diện

Quy định đầy đủ ở `docs/ui-prototype/DESIGN.md`. Các màn liên quan đến đặt sân đều dựng quanh lưới sân × giờ, để người dùng nhìn một lần là biết ô nào trống, ô nào đã cọc.

| Thành phần | Quy định |
| --- | --- |
| Màu | Nền giấy ấm `#f7f6f2`, khung trắng `#ffffff`, chữ `#171916`, chữ phụ `#666862`. Một màu nhấn duy nhất là xanh sân `#1f6b3a`, chỉ dùng cho thứ người dùng đã chọn, đang giữ và nút chính. Màu trạng thái: chờ cọc `#8a5300`, hủy và lỗi `#b42318`, hoàn tất `#1f5a99` |
| Chữ | Mona Sans cho chữ thường và tiêu đề, chỉ hai độ đậm 400 và 500. Giờ và số tiền viết bằng Geist Mono số đều để cột số thẳng hàng, ví dụ `19:00`, `276.000đ` |
| Hình khối | Bo tròn lớn: ô giờ 12px, bảng 20px, nút và nhãn dạng viên thuốc. Khung tách khỏi nền bằng bóng đổ dài, không dùng viền xám |
| Nút | Cao 44px. Nút chính nền xanh sân chữ trắng; nút phụ nền trắng. Khi focus có viền xanh 2px |
| Nhãn trạng thái | Chờ đặt cọc màu vàng nâu, đã đặt cọc màu xanh, hoàn tất màu xanh dương, đã hủy màu xám. Nhãn đúng với 4 trạng thái ở QĐ7 |
| Lưới sân × giờ | Hàng là sân con, cột là giờ. Ô trống nền nhạt; ô đã cọc nền xám; ô người khác đang giữ viền nét đứt; ô mình chọn nền xanh. Dưới lưới là thanh tóm tắt giờ đã chọn và tổng tiền |
| Bố cục | Từ màn 1024×600 trở lên mỗi trang nằm trọn một màn hình, danh sách dài thì chia trang. Đặt sân mở trong ngăn trượt bên phải (Dịch vụ, Cọc, Xong), không chuyển trang |
| Số tiền | Giao diện không tự tính tiền. Mọi số tiền (giá, cọc, tiền hoàn, số dư) lấy từ response của API |

Giao diện thật khác bản mẫu ở ba chỗ: lưới giờ hiện từng sân con một (chọn sân bằng thẻ phía trên), xác nhận đặt sân là một trang riêng `/booking/confirm` thay cho ngăn trượt, và hủy đặt sân là hộp thoại trong trang chi tiết đơn.

#### 5.3 Màn hình chính

##### P03 - Tìm và lọc sân

Lọc theo tên cơ sở, thành phố, môn thể thao; danh sách cơ sở bên trái, bản đồ bên phải.

![P03 Tìm và lọc sân](images/d08-tim-san.jpg)

##### P04 - Chi tiết sân và lịch trống

Chọn sân con và ngày trong 7 ngày tới, rồi chọn các khung giờ liên tiếp. Ô hiện trạng thái trống, đã qua giờ, đang giữ chỗ, đã đặt, đang chọn. Thanh dưới cùng hiện giờ đã chọn và tổng tiền.

![P04 Chi tiết sân và lịch trống](images/d09-chi-tiet-san.jpg)

##### P05 - Xác nhận đặt sân

Giá từng khung giờ kèm quy tắc và hệ số, dịch vụ đã chọn, tổng tiền, tiền cọc 30%, phần trả tại sân và số dư ví sau khi cọc.

![P05 Xác nhận đặt sân](images/d10-xac-nhan-dat-san.jpg)

##### P07 - Lịch đặt của tôi

Danh sách đơn chia tab theo trạng thái, thẻ buổi sắp tới kèm thời gian còn lại, số cọc đang giữ. Bấm một đơn để xem chi tiết.

![P07 Lịch đặt của tôi](images/d16-lich-dat-cua-toi.jpg)

##### P08 - Hủy đặt sân

Hộp thoại trong trang chi tiết đơn `/bookings/:id`. Thanh mốc hoàn cọc 0%, 50%, 80% theo số giờ còn lại trước giờ chơi (QĐ5), kèm số tiền hoàn vào ví, phần chuyển cho chủ sân và ô lý do hủy bắt buộc.

![P08 Hủy đặt sân](images/d11-huy-dat-san.jpg)

##### P09 - Ví của khách

Số dư và lịch sử giao dịch, lọc theo loại: nạp tiền, đặt cọc, hoàn cọc, bồi thường, quyết toán.

![P09 Ví của khách](images/d12-vi-khach.jpg)

##### P13 - Bảng giá và hệ số

Chọn cơ sở, thêm hoặc sửa quy tắc giờ cao điểm, cuối tuần, ngày lễ với hệ số 1,20–1,50, rồi lưu cả bảng một lần.

![P13 Bảng giá và hệ số](images/d13-bang-gia.jpg)

##### P14 - Lịch đặt theo ngày

Chủ sân chọn cơ sở và ngày, xem số đơn, tiền sân, tiền cọc đã giữ và danh sách đơn theo từng sân, lọc theo trạng thái. Sau giờ chơi, chủ sân bấm xác nhận hoàn tất để nhận tiền cọc (U018).

![P14 Lịch đặt theo ngày](images/d14-lich-dat-chu-san.jpg)

##### P16 - Admin cấp tiền

Tìm và lọc người dùng theo vai trò, nhập số tiền hoặc chọn nhanh, ghi nội dung, xem trước số dư sau khi cấp.

![P16 Admin cấp tiền](images/d15-admin-cap-tien.jpg)

##### Ghép đội - Danh sách bài tìm đồng đội

Không nằm trong wireframe P01 đến P17. Khách hàng và chủ sân xem bài của mọi người hoặc bài của mình, xin tham gia, đăng bài mới từ đơn đã cọc (FR-26, FR-27). Thanh tiến độ cho biết bài đã nhận bao nhiêu người.

![Ghép đội, danh sách bài](images/d17-ghep-doi.jpg)

##### Duyệt ghép đội - Người đăng ký

Chủ bài nhận hoặc từ chối từng người đăng ký. Đủ số người cần thì bài tự đóng (FR-28).

![Ghép đội, duyệt người đăng ký](images/d18-ghep-doi-ung-vien.jpg)

#### 5.4 Màn hình và đường dẫn

Bản mẫu có một số phần chưa có API, ví dụ biểu đồ số dư, ảnh và đánh giá cơ sở. Giao diện thật không làm các phần này. Đường dẫn lấy theo `frontend/` ngày 05/12/2026, gồm các PR giao diện nêu ở đầu mục 5.

| Mã | Màn hình | Đường dẫn | Trạng thái |
| --- | --- | --- | --- |
| P01 | Đăng ký | `/register` | Đã có |
| P02 | Đăng nhập | `/login`, `/forgot-password` | Đã có |
| P03 | Tìm và lọc sân | `/courts` | Đã có |
| P04 | Chi tiết sân và lịch trống | `/courts/:id` | Đã có |
| P05 | Xác nhận đặt sân | `/booking/confirm`, `/bookings/:id/deposit` | Đã có |
| P06 | Kết quả đặt cọc | `/bookings/:id/deposit` (sau khi cọc xong) | Đã có |
| P07 | Lịch đặt của tôi | `/bookings` | Đã có |
| P08 | Hủy đặt sân | `/bookings/:id` (hộp thoại hủy) | Đã có |
| P09 | Ví của khách | `/wallet` | Đã có |
| P10 | Danh sách cụm sân | `/owner/facilities` | Đã có |
| P11 | Tạo và sửa cụm sân, sân con | `/owner/facilities/new`, `/owner/facilities/:id`, `/owner/courts/:courtId/edit` | Đã có |
| P12 | Giờ mở cửa | `/owner/facilities/:id`, `/owner/courts/:courtId/edit` | Đã có |
| P13 | Bảng giá và hệ số | `/owner/pricing` | Đã có |
| P14 | Lịch đặt theo ngày | `/owner/bookings` | Đã có |
| P15 | Ví của chủ sân | `/owner/wallet` | Đã có |
| P16 | Admin cấp tiền | `/admin` | Đã có |
| P17 | Danh sách giao dịch | | Chưa làm |
| Ngoài wireframe | Ghép đội | `/team-posts` | Đã có |
| Ngoài wireframe | Danh mục ngày lễ (U009) | `/admin/holidays` | Đã có |
