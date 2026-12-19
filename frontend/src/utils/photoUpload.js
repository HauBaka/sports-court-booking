// Giới hạn tải ảnh phải khớp backend:
// - app/services/image_storage.py: MAX_IMAGE_BYTES = 5 MB, ALLOWED_IMAGE_TYPES = jpeg/png/webp.
// Backend đọc magic bytes của nội dung tệp, còn frontend chỉ kiểm được MIME và đuôi tệp
// nên hai lớp này bổ sung nhau: chặn sớm ở FE, BE vẫn là lớp chốt.
export const MAX_PHOTO_BYTES = 5 * 1024 * 1024;
export const MAX_PHOTO_MB = 5;

const EXT_BY_MIME = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };
const MIME_BY_EXT = {
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
};

export const PHOTO_MIMES = Object.keys(EXT_BY_MIME);

// Cho thuộc tính accept của <input type="file">: lọc cả theo đuôi (có dấu chấm) và theo MIME.
export const PHOTO_ACCEPT_ATTR = [
  ...Object.keys(MIME_BY_EXT).map((ext) => `.${ext}`),
  ...PHOTO_MIMES,
].join(",");

function extOf(name) {
  const raw = String(name ?? "");
  const dot = raw.lastIndexOf(".");
  return dot === -1 ? "" : raw.slice(dot + 1).toLowerCase();
}

// MIME hợp lệ của tệp: tin trường type trước, thiếu type (một số OS/trình duyệt) thì đoán theo đuôi.
export function resolvePhotoMime(file) {
  if (!file) return null;
  if (file.type && file.type in EXT_BY_MIME) return file.type;
  return MIME_BY_EXT[extOf(file.name)] ?? null;
}

// Trả chuỗi lỗi tiếng Việt (rỗng khi hợp lệ), trùng thông điệp 413/415 của backend.
export function validatePhotoFile(file) {
  if (!file) return "Không đọc được tệp đã chọn.";
  if (file.size > MAX_PHOTO_BYTES) return `Tệp ảnh vượt quá giới hạn ${MAX_PHOTO_MB} MB.`;
  if (!resolvePhotoMime(file)) return "Chỉ chấp nhận ảnh JPEG, PNG hoặc WebP.";
  return "";
}
