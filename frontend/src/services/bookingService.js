import api from "./api";

// POST /api/v1/bookings/calculate-price — tính tiền trước khi đặt (spec 3.2).
export const calculatePrice = (payload) =>
  api.post("/bookings/calculate-price", payload);

// POST /api/v1/bookings — tạo đơn & giữ chỗ 10 phút (spec 3.3).
export const createBooking = (payload) =>
  api.post("/bookings", payload);

// GET /api/v1/bookings/:id — chi tiết đơn đặt sân (spec 3.6).
export const getBookingDetail = (bookingId) =>
  api.get(`/bookings/${bookingId}`);

// POST /api/v1/bookings/:id/deposit — thanh toán cọc 30% qua ví (spec 3.4).
export const depositBooking = (bookingId) =>
  api.post(`/bookings/${bookingId}/deposit`);

// GET /api/v1/bookings/{id}/cancel-preview — xem trước hoàn cọc (spec 4.1).
export const getCancelPreview = (bookingId) =>
  api.get(`/bookings/${bookingId}/cancel-preview`);

// POST /api/v1/bookings/{id}/cancel — hủy đơn (spec 4.2).
export const cancelBooking = (bookingId, cancelReason) =>
  api.post(`/bookings/${bookingId}/cancel`, { cancel_reason: cancelReason });

// GET /api/v1/bookings — danh sách lịch đặt (spec 3.5). Customer tự động thấy đơn của mình.
export const listBookings = (params = {}) =>
  api.get("/bookings", { params });

// POST /api/v1/bookings/:id/complete — chủ sân xác nhận hoàn tất buổi chơi, kết toán cọc (spec 4.3).
export const completeBooking = (bookingId) =>
  api.post(`/bookings/${bookingId}/complete`);

// POST /api/v1/bookings/:id/review — tạo đánh giá cho đơn COMPLETED (spec 3.8).
// payload: { rating: number (1–5), comment?: string | null }
export const submitReview = (bookingId, payload) =>
  api.post(`/bookings/${bookingId}/review`, payload);
