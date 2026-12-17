import api from "./api";

// GET /api/v1/facilities/:id/reviews — danh sách đánh giá của cơ sở (spec 2.14).
// params: { page, limit }
export const getFacilityReviews = (facilityId, params = {}) =>
  api.get(`/facilities/${facilityId}/reviews`, { params });
