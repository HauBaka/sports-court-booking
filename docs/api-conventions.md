# QUY ƯỚC API: RESPONSE, MÃ LỖI VÀ XÁC THỰC

> **Tài liệu tham chiếu:** Task [SCB-54] - Dự án Hệ thống Quản lý và Đặt sân Thể thao  
> **Áp dụng cho:** Đội ngũ Frontend (React) và Backend (FastAPI)

---

## 1. NGUYÊN TẮC THIẾT KẾ CHUNG

1. **Giao thức & Định dạng:**
   - Toàn bộ giao tiếp sử dụng **HTTPS**. Request có body dùng `application/json`, riêng tải ảnh dùng `multipart/form-data` với trường `file` theo Epic 7 của `api-endpoints.md`. Phản hồi có body dùng JSON.
   - Đường dẫn API gốc: `/api/v1/`
2. **Quy ước đặt tên (Naming Conventions):**
   - **URL/Endpoint:** Viết thường, nối bằng dấu gạch ngang (kebab-case), danh từ số nhiều cho tài nguyên.  
     *Ví dụ:* `/api/v1/courts`, `/api/v1/booking-slots`
   - **JSON Key (Body Request & Response):** Sử dụng **snake_case**.  
     *Ví dụ:* `court_id`, `start_time`, `total_amount`, `is_active`
   - **Query Parameters:** Sử dụng **snake_case**.  
     *Ví dụ:* `?page=1&limit=10&court_type=badminton`
3. **Thời gian (Date & Time):**
   - Tất cả thời gian gửi lên và trả về đều theo chuẩn **ISO 8601 UTC**:  
     `YYYY-MM-DDTHH:mm:ssZ` (Ví dụ: `2026-10-22T14:30:00Z`).
4. **Tiền tệ (Currency):**
   - Số tiền được trả về dưới dạng số nguyên (`integer`, đơn vị VNĐ), không dùng số thập phân.

---

## 2. QUY ƯỚC CẤU TRÚC RESPONSE (RESPONSE FORMAT)

Mọi phản hồi từ Backend đều có cấu trúc JSON thống nhất để Frontend dễ dàng viết bộ lọc dữ liệu (response interceptor).

### 2.1. Phản hồi thành công (Success Response)

#### A. Đối tượng đơn lẻ (Single Object)
Áp dụng cho các thao tác lấy chi tiết (`GET /courts/{id}`), tạo mới (`POST`), cập nhật (`PUT`/`PATCH`):

```json
{
  "success": true,
  "message": "Lấy thông tin sân thành công",
  "data": {
    "id": 1,
    "name": "Sân Cầu Lông A1",
    "court_type": "badminton",
    "price_per_hour": 120000,
    "created_at": "2026-10-22T08:00:00Z"
  }
}
```

#### B. Danh sách có phân trang (Paginated List)
Áp dụng cho các API lấy danh sách như `GET /courts`, `GET /bookings`, `GET /wallets/me/transactions`, `GET /admin/transactions`, `GET /facilities/{id}/reviews`, `GET /team-posts` và `GET /team-posts/{id}/applications`.

```json
{
  "success": true,
  "message": "Lấy danh sách sân thành công",
  "data": [
    {
      "id": 1,
      "name": "Sân Cầu Lông A1",
      "price_per_hour": 120000
    },
    {
      "id": 2,
      "name": "Sân Cầu Lông A2",
      "price_per_hour": 120000
    }
  ],
  "meta": {
    "page": 1,
    "limit": 10,
    "total": 45,
    "total_pages": 5
  }
}
```

#### C. Thao tác không trả về dữ liệu (No Content / Action Only)
Áp dụng cho các thao tác như xóa (`DELETE`), đăng xuất (`POST /auth/logout`):

```json
{
  "success": true,
  "message": "Hủy lịch đặt sân thành công",
  "data": null
}
```

---

## 3. QUY ƯỚC MÃ LỖI & PHẢN HỒI LỖI (ERROR HANDLING)

### 3.1. HTTP Status Codes chuẩn

| Status Code | Tên chuẩn | Khi nào sử dụng |
| :--- | :--- | :--- |
| **200** | OK | Thao tác thành công có dữ liệu trả về. |
| **201** | Created | Tạo mới tài nguyên thành công. |
| **204** | No Content | Xóa hoặc xử lý thành công không cần dữ liệu. |
| **400** | Bad Request | Dữ liệu gửi lên sai quy tắc logic nghiệp vụ. |
| **401** | Unauthorized | Chưa xác thực, token không hợp lệ hoặc đã hết hạn. |
| **403** | Forbidden | Đã xác thực nhưng không có quyền thực hiện hành động. |
| **404** | Not Found | Tài nguyên không tồn tại trong hệ thống. |
| **409** | Conflict | Xung đột trạng thái (ví dụ: đặt trùng khung giờ đã khóa). |
| **413** | Content Too Large | Tệp gửi lên vượt giới hạn dung lượng. |
| **415** | Unsupported Media Type | Loại tệp gửi lên không được hỗ trợ. |
| **422** | Unprocessable Entity | Dữ liệu gửi lên sai schema hoặc vi phạm ràng buộc của trường, ví dụ số tiền cấp vượt giới hạn. |
| **429** | Too Many Requests | Gửi yêu cầu quá tần suất cho phép (ví dụ: cooldown gửi lại OTP). |
| **500** | Internal Server Error | Lỗi hệ thống server ngoài ý muốn. |
| **503** | Service Unavailable | Dịch vụ cần cho thao tác hiện không khả dụng, ví dụ lưu trữ ảnh R2. |

### 3.2. Cấu trúc JSON phản hồi lỗi thống nhất

Khi xảy ra lỗi (HTTP Status >= 400), response trả về luôn tuân theo mẫu sau:

```json
{
  "success": false,
  "error": {
    "code": "SLOT_ALREADY_BOOKED",
    "message": "Khung giờ 19:00 - 20:00 ngày 25/10/2026 đã có người đặt cọc.",
    "details": null
  }
}
```

*Trường hợp lỗi Validate dữ liệu (HTTP 422), `details` sẽ chứa chi tiết từng trường bị sai:*
```json
{
  "success": false,
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Dữ liệu gửi lên không hợp lệ.",
    "details": [
      {
        "field": "phone_number",
        "issue": "Số điện thoại phải có 10 chữ số."
      },
      {
        "field": "start_time",
        "issue": "Thời gian bắt đầu không được ở quá khứ."
      }
    ]
  }
}
```

### 3.3. Bảng danh mục Business Error Codes chuẩn hóa (Đồng bộ FE & BE)

| Nhóm | Mã lỗi (`code`) | HTTP Status | Ý nghĩa & Tình huống phát sinh |
| :--- | :--- | :---: | :--- |
| **1. Chung (Common)** | `INVALID_REQUEST` | **400** | Yêu cầu không hợp lệ hoặc dữ liệu sai quy tắc logic nghiệp vụ. |
| | `VALIDATION_ERROR` | **422** | Sai định dạng Schema (Pydantic validation). Trả về chi tiết mảng `details`. |
| | `RESOURCE_NOT_FOUND` | **404** | Không tìm thấy tài nguyên yêu cầu trong hệ thống. |
| | `INTERNAL_SERVER_ERROR` | **500** | Lỗi server nội bộ hoặc Database Exception ngoài ý muốn. |
| **2. Xác thực & Phân quyền (Auth)** | `AUTH_INVALID_CREDENTIALS` | **401** | Email hoặc mật khẩu không chính xác khi đăng nhập. |
| | `AUTH_LOGIN_TOO_MANY_ATTEMPTS` | **429** | Email đang bị giới hạn đăng nhập sau 5 lần sai trong 15 phút. |
| | `AUTH_TOKEN_EXPIRED` | **401** | Access token JWT đã hết hạn (`exp`), cần đăng nhập lại. |
| | `AUTH_TOKEN_INVALID` | **401** | Token không đúng định dạng JWT, chữ ký xác thực HMAC không hợp lệ, hoặc token đã bị thu hồi (đăng xuất, đặt lại mật khẩu) hay thiếu `jti`. Cần đăng nhập lại. |
| | `AUTH_UNAUTHORIZED` | **401** | Request yêu cầu đăng nhập nhưng thiếu Header `Authorization: Bearer <token>`. |
| | `AUTH_FORBIDDEN` | **403** | Không đủ quyền truy cập (ví dụ khách hàng gọi API admin hoặc chủ sân khác). |
| | `AUTH_EMAIL_EXISTS` | **409** | Email đã được đăng ký bởi tài khoản khác trong hệ thống. |
| | `AUTH_PHONE_EXISTS` | **409** | Số điện thoại đã được đăng ký trong hệ thống. |
| | `AUTH_OTP_INVALID` | **400** | Mã xác thực OTP không chính xác hoặc không khớp với email/mục đích (hoặc mã đã bị hủy do nhập sai đủ 5 lần). |
| | `AUTH_OTP_EXPIRED` | **400** | Mã xác thực OTP đã quá thời hạn hiệu lực (hạn 5 phút kể từ lúc gửi). |
| | `AUTH_OTP_TOO_MANY_ATTEMPTS` | **400** | Nhập sai OTP đủ 5 lần; hệ thống tự động hủy mã OTP (ở lần sai thứ 5 trả mã lỗi này, các lần gọi tiếp theo trả `AUTH_OTP_INVALID`). |
| | `AUTH_OTP_TOO_SOON` | **429** | Yêu cầu gửi lại OTP quá sớm, chưa đủ thời gian giãn cách 60 giây (cooldown). |
| **3. Cơ sở & Sân con (Facilities & Courts)** | `FACILITY_NOT_FOUND` | **404** | Không tìm thấy cơ sở thể thao theo ID yêu cầu. |
| | `COURT_NOT_FOUND` | **404** | Không tìm thấy sân con theo ID yêu cầu. |
| | `COURT_INACTIVE` | **400** | Sân con đang tạm dừng hoạt động hoặc bảo trì (`is_active = false`). |
| | `TIME_SLOT_INVALID` | **400** | Khung giờ nằm ngoài giờ mở cửa/đóng cửa của sân con (`court_slots`). |
| | `PRICING_NOT_FOUND` | **404** | Chưa cấu hình bảng giá cơ sở hoặc bảng giá theo thời điểm cho khung giờ này. |
| | `CANNOT_UPDATE_COURT_SCHEDULE_ACTIVE_BOOKINGS` | **400** | Không thể đổi giờ mở/đóng cửa vì đang có đơn đặt cọc hợp lệ trong tương lai. |
| | `CANNOT_DEACTIVATE_COURT_ACTIVE_BOOKINGS` | **400** | Không thể tắt hoạt động sân (`is_active = false`) vì đang có đơn đặt cọc trong tương lai. |
| | `HOLIDAY_DATE_EXISTS` | **409** | Ngày lễ (`holiday_date`) đã có trong danh sách, không được tạo hoặc sửa thành ngày trùng (ánh xạ từ `uq_holidays_date`). |
| | `HOLIDAY_NOT_FOUND` | **404** | Không tìm thấy ngày lễ theo ID yêu cầu. |
| | `HOLIDAY_IN_USE` | **409** | Không thể xóa ngày lễ vì đang được dùng trong quy tắc giá (`pricing_rules.holiday_id`). |
| **4. Đặt sân & Giữ chỗ (Bookings)** | `BOOKING_NOT_FOUND` | **404** | Không tìm thấy đơn đặt sân. |
| | `SLOT_ALREADY_BOOKED` | **409** | Khung giờ đã có người đặt cọc (`DEPOSITED`) hoặc đang trong thời gian giữ chỗ hợp lệ (`PENDING_DEPOSIT`). |
| | `CANNOT_BOOK_OWN_FACILITY` | **400** | Chủ sân không thể đặt sân tại cơ sở do mình sở hữu. |
| | `INVALID_BOOKING_TIME` | **400** | Khung giờ đặt nằm ngoài giờ hoạt động của sân hoặc cơ sở, hoặc giờ bắt đầu không ở tương lai khi đặt sân hay tạo bài ghép đội. |
| | `CANNOT_CANCEL_BOOKING` | **400** | Chỉ đơn `PENDING_DEPOSIT` hoặc `DEPOSITED` mới được hủy và chỉ khi `:now < start_at`. |
| | `CANNOT_DEPOSIT_EXPIRED_BOOKING` | **400** | Đơn đặt sân đã quá hạn giữ chỗ 10 phút, không thể thanh toán cọc. |
| | `CANNOT_SETTLE_BEFORE_START` | **400** | Buổi chơi chưa diễn ra (`:now < start_at`), không thể kết toán cọc cho chủ sân. |
| | `CANNOT_SETTLE_BOOKING` | **400** | Chỉ kết toán đơn `DEPOSITED`. Áp dụng cả khi đơn đã `COMPLETED` do kết toán trước đó. |
| **5. Ví & Tiền cọc (Wallets & Payments)** | `WALLET_NOT_FOUND` | **404** | Không tìm thấy ví nội bộ của người dùng trong hệ thống. |
| | `WALLET_INSUFFICIENT_BALANCE` | **402** | Số dư ví hiện tại không đủ 30% tiền cọc (QĐ4, QĐ6, ánh xạ từ `chk_wallets_balance`). |
| | `DEPOSIT_AMOUNT_INVALID` | **400** | Số tiền nạp cấp vào ví (`TOPUP`) hoặc tiền cọc phải lớn hơn 0 VNĐ. |
| | `TOPUP_TARGET_INVALID` | **422** | Người nhận là admin, tài khoản hệ thống hoặc không có vai trò `customer` hay `owner`. |
| | `TOPUP_AMOUNT_TOO_LARGE` | **422** | Số tiền cấp vượt 50.000.000 VNĐ mỗi lần. |
| **6. Ghép đội (Matchmaking - Epic 6)** | `BOOKING_NOT_DEPOSITED` | **400** | Chỉ đơn đặt sân đã thanh toán cọc (`DEPOSITED`) mới được phép tạo bài đăng tìm đồng đội. |
| | `TEAM_POST_CLOSED` | **400** | Chỉ có thể ứng tuyển hoặc xử lý đơn ứng tuyển khi bài ở trạng thái `OPEN` và chưa đến giờ chơi. |
| | `CANNOT_APPLY_OWN_POST` | **400** | Không thể tự nộp đơn ứng tuyển vào chính bài đăng do mình tạo. |
| | `APPLICATION_ALREADY_EXISTS` | **409** | Bạn đã có đơn ứng tuyển đang chờ duyệt hoặc đã được chấp thuận cho bài này. |
| | `TEAM_POST_NOT_FOUND` | **404** | Không tìm thấy bài đăng ghép đội. |
| | `TEAM_POST_ALREADY_EXISTS` | **409** | Đơn đặt sân đã có bài đăng ghép đội `OPEN`. |
| | `APPLICATION_NOT_FOUND` | **404** | Không tìm thấy đơn ứng tuyển trong bài đăng được yêu cầu. |
| | `APPLICATION_NOT_PENDING` | **400** | Đơn ứng tuyển không còn ở trạng thái `PENDING` nên không thể duyệt hoặc từ chối. |
| **7. Đánh giá sân** | `BOOKING_NOT_COMPLETED` | **400** | Chỉ đơn ở trạng thái `COMPLETED` được đánh giá. |
| | `REVIEW_ALREADY_EXISTS` | **409** | Đơn đã có đánh giá. |
| | `RATING_INVALID` | **422** | Đã gửi `rating` nhưng giá trị gốc không phải số nguyên JSON từ 1 đến 5. |
| **8. Ảnh** | `FILE_TYPE_INVALID` | **415** | Nội dung tệp không phải ảnh JPEG, PNG hoặc WebP hợp lệ. |
| | `FILE_TOO_LARGE` | **413** | Tệp ảnh vượt quá 5.242.880 byte, hoặc request body vượt quá 6.291.456 byte. |
| | `PHOTO_LIMIT_REACHED` | **409** | Cơ sở đã có 10 ảnh hoặc sân con đã có 5 ảnh. |
| | `IMAGE_STORAGE_UNAVAILABLE` | **503** | Backend thiếu cấu hình R2 hoặc không thể thao tác với R2. |

*Theo QĐ5, hủy đơn `DEPOSITED` trong khoảng dưới 12 giờ và trước `start_at` trả `200 OK`, hoàn 0% và chuyển toàn bộ cọc cho chủ sân. Với đơn `PENDING_DEPOSIT` hủy hợp lệ, số tiền hoàn và bồi thường đều bằng 0 VNĐ, số dư giữ nguyên và không phát sinh giao dịch ví.*

---

## 4. QUY ƯỚC XÁC THỰC & PHÂN QUYỀN (AUTHENTICATION & AUTHORIZATION)

### 4.1. Cơ chế xác thực
- Hệ thống sử dụng **JSON Web Token (JWT)** chuẩn HMAC-SHA256.
- Khi người dùng đăng nhập thành công qua `POST /api/v1/auth/login`, Backend trả về `access_token`.
- Frontend lưu `access_token` vào `localStorage` hoặc bộ nhớ an toàn.

### 4.2. Truyền Token qua Header
Mọi request cần xác thực bắt buộc phải đính kèm Header:
```http
Authorization: Bearer <access_token>
```

### 4.3. Cấu trúc Payload của JWT Token
```json
{
  "sub": 12,
  "email": "customer@example.com",
  "role": "customer",
  "exp": 1792670400,
  "iat": 1792584000
}
```

### 4.4. Phân quyền người dùng (User Roles)
Hệ thống gồm 3 nhóm quyền người dùng:
1. `customer`: Khách hàng tìm sân, đặt sân, hủy đặt cọc, xem ví cá nhân.
2. `owner`: Chủ sân quản lý cụm sân, sân con, giờ mở cửa và bảng giá thời điểm của mình, đồng thời xem lịch đặt và ví chủ sân. Chủ sân có thể đặt sân ở cơ sở khác, thanh toán cọc và hủy đơn do mình đặt.
3. `admin`: Quản trị viên cấp cao quản lý tài khoản toàn hệ thống. Theo QĐ6, admin cấp tiền mới vào hệ thống qua `TOPUP` cho ví của khách hàng và chủ sân, tối đa 50.000.000 VNĐ mỗi lần. Xem mục 5.3 của `api-endpoints.md`.

---

## 5. HƯỚNG DẪN TÍCH HỢP DÀNH CHO FRONTEND (REACT)

Đoạn mã mẫu cấu hình Axios Interceptor cho Frontend để tự động áp dụng quy ước:

```javascript
import axios from 'axios';

const apiClient = axios.create({
  baseURL: import.meta.env.VITE_API_URL || 'http://localhost:8000/api/v1',
  headers: {
    'Content-Type': 'application/json',
  },
});

// Request Interceptor: Tự động gắn token
apiClient.interceptors.request.use(
  (config) => {
    const token = localStorage.getItem('access_token');
    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    }
    return config;
  },
  (error) => Promise.reject(error)
);

// Response Interceptor: Xử lý Response chuẩn và mã lỗi
apiClient.interceptors.response.use(
  (response) => {
    // Trả thẳng dữ liệu từ payload chuẩn { success, message, data, meta }
    return response.data;
  },
  (error) => {
    const status = error.response ? error.response.status : null;
    const errorData = error.response ? error.response.data?.error : null;

    if (status === 401) {
      // Hết hạn phiên đăng nhập -> Đăng xuất và điều hướng về trang Login
      localStorage.removeItem('access_token');
      window.location.href = '/login?expired=true';
    }

    // Ném lỗi để component/toast hiển thị error.message hoặc error.code
    return Promise.reject(errorData || {
      code: 'NETWORK_ERROR',
      message: 'Không thể kết nối đến máy chủ. Vui lòng thử lại!'
    });
  }
);

export default apiClient;
```

---

## 6. QUY TRÌNH REVIEW & XÁC NHẬN

- [ ] Phía **Backend**: Đã hoàn thiện văn bản và cam kết phản hồi đúng cấu trúc.
- [ ] Phía **Frontend** (phụ trách: Đăng): Đã đọc, thảo luận và đồng ý với các định dạng trên để tiến hành xây dựng giao diện.
