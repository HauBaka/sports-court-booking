import api from "./api";

// Giới hạn số ảnh mỗi bộ, khớp FACILITY_PHOTO_LIMIT / COURT_PHOTO_LIMIT
// trong app/services/photo_service.py của backend.
export const FACILITY_PHOTO_LIMIT = 10;
export const COURT_PHOTO_LIMIT = 5;

// Endpoint upload (7.2 và 7.4) yêu cầu multipart với đúng một phần `file`,
// nên phải đè Content-Type mặc định application/json của instance api.
function photoFormData(file) {
  const formData = new FormData();
  formData.append("file", file, file.name);
  return formData;
}

const MULTIPART_HEADERS = { "Content-Type": "multipart/form-data" };

// 7.1 — Tải lên hoặc thay ảnh đại diện của chính mình (một ảnh, thay thế ảnh cũ).
export const uploadMyAvatar = (file) =>
  api.put("/users/me/avatar", photoFormData(file), {
    headers: MULTIPART_HEADERS,
  });

// 7.2 — Thêm ảnh cơ sở (chủ sân sở hữu cơ sở).
export const addFacilityPhoto = (facilityId, file) =>
  api.post(`/facilities/${facilityId}/photos`, photoFormData(file), {
    headers: MULTIPART_HEADERS,
  });

// 7.3 — Xóa ảnh cơ sở.
export const deleteFacilityPhoto = (facilityId, photoId) =>
  api.delete(`/facilities/${facilityId}/photos/${photoId}`);

// 7.4 — Thêm ảnh sân con.
export const addCourtPhoto = (courtId, file) =>
  api.post(`/courts/${courtId}/photos`, photoFormData(file), {
    headers: MULTIPART_HEADERS,
  });

// 7.5 — Xóa ảnh sân con.
export const deleteCourtPhoto = (courtId, photoId) =>
  api.delete(`/courts/${courtId}/photos/${photoId}`);

// Component dùng chung chỉ cần biết loại bộ ảnh; hàm này gom API và giới hạn tương ứng.
export function photoApiFor(kind) {
  switch (kind) {
    case "facility":
      return {
        add: addFacilityPhoto,
        remove: deleteFacilityPhoto,
        limit: FACILITY_PHOTO_LIMIT,
        label: "cơ sở",
      };
    case "court":
      return {
        add: addCourtPhoto,
        remove: deleteCourtPhoto,
        limit: COURT_PHOTO_LIMIT,
        label: "sân con",
      };
    case "avatar":
      // Avatar là ảnh đơn thay thế chứ không phải bộ ảnh: không có endpoint xóa
      // và không giới hạn số lượng, nên limit/remove để trống cho component tự ẩn.
      return {
        add: (_userId, file) => uploadMyAvatar(file),
        remove: null,
        limit: null,
        label: "đại diện",
      };
    default:
      throw new Error(`photoService: loại bộ ảnh không hỗ trợ "${kind}"`);
  }
}
