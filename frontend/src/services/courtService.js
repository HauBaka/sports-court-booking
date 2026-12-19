import api from "./api";

// GET /api/v1/courts/{court_id} — xem chi tiết sân con (spec 2.6).
export const getCourt = (courtId) => api.get(`/courts/${courtId}`);

// PATCH /api/v1/courts/{court_id} — cập nhật thông tin sân con (spec 2.7).
// Tất cả field đều optional (partial update).
export const updateCourt = (courtId, payload) => api.patch(`/courts/${courtId}`, payload);

// GET /api/v1/courts/{court_id}/slots?date=YYYY-MM-DD — lưới khung giờ theo ngày (spec 3.1).
export const getCourtSlots = (courtId, date) =>
  api.get(`/courts/${courtId}/slots`, { params: { date } });

// PATCH /api/v1/courts/{court_id}/slot-prices — sửa giá cơ sở theo khung giờ (spec 2.15).
// Body là mảng [{ time_slot_id, base_price }], ít nhất 1 phần tử, base_price 0–10.000.000.
export const updateSlotPrices = (courtId, prices) =>
  api.patch(`/courts/${courtId}/slot-prices`, prices);
