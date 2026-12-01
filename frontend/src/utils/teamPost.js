export const APPLY_ERRORS = {
  CANNOT_APPLY_OWN_POST: "Người tạo bài không thể tự gửi yêu cầu ứng tuyển vào bài đăng của chính mình.",
  APPLICATION_ALREADY_EXISTS: "Bạn đã có đơn ứng tuyển đang chờ duyệt hoặc đã được chấp thuận cho bài này.",
  TEAM_POST_CLOSED: "Bài đăng không còn nhận người.",
};

// "2026-11-10" -> "10/11/2026" (đã là ngày VN, không đổi múi giờ)
export const formatDate = (d) => d.split("-").reverse().join("/");

export const formatHour = (iso) =>
  new Date(iso).toLocaleTimeString("vi-VN", {
    hour: "2-digit", minute: "2-digit", timeZone: "Asia/Ho_Chi_Minh",
  });

export const hasStarted = (iso) => new Date(iso) <= new Date();
