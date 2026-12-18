import { useEffect, useRef, useState } from "react";
import Icon from "./ui/Icon";
import { photoApiFor } from "../services/photoService";
import { PHOTO_ACCEPT_ATTR, MAX_PHOTO_MB, validatePhotoFile } from "../utils/photoUpload";

// Thông điệp lỗi trùng các code backend (FILE_TOO_LARGE, FILE_TYPE_INVALID,
// PHOTO_LIMIT_REACHED, IMAGE_STORAGE_UNAVAILABLE) để người dùng thấy đúng ý máy chủ.
const FIXED_ERRORS = {
  FILE_TOO_LARGE: `Tệp ảnh vượt quá giới hạn ${MAX_PHOTO_MB} MB.`,
  FILE_TYPE_INVALID: "Chỉ chấp nhận ảnh JPEG, PNG hoặc WebP.",
  IMAGE_STORAGE_UNAVAILABLE: "Kho lưu ảnh tạm thời không khả dụng. Vui lòng thử lại sau.",
};

function errorText(err, label, limit) {
  if (!err) return "Không tải được ảnh. Vui lòng thử lại.";
  if (err.code === "PHOTO_LIMIT_REACHED") return `Mỗi ${label} chỉ được tối đa ${limit} ảnh.`;
  return FIXED_ERRORS[err.code] || err.message || "Không tải được ảnh. Vui lòng thử lại.";
}

function makePreviewUrl(file) {
  try {
    if (typeof URL?.createObjectURL === "function") return URL.createObjectURL(file);
  } catch {
    // jsdom hoặc môi trường không hỗ trợ: vẫn hiển thị tên tệp để người dùng xác nhận.
  }
  return null;
}

/**
 * PhotoUploader — quản lý bộ ảnh cơ sở hoặc sân con (Epic 7, mục 7.2–7.5).
 *
 * Chặn tệp sai loại (chỉ JPEG/PNG/WebP) hoặc quá 5 MB ngay tại trình duyệt,
 * cho xem trước trước khi tải lên, và hiện lỗi rõ ràng theo thông điệp backend.
 *
 * @param {{
 *   kind?: "facility" | "court" | "avatar", // chọn bộ API và giới hạn tương ứng
 *   id: number,                            // id cơ sở, sân con, hoặc user (avatar bỏ qua)
 *   photos?: Array<{id:number,url:string,is_primary?:boolean}>,
 *   title?: string,                        // tiêu đề khối; truyền null để ẩn
 *   deletable?: boolean,                   // false để ẩn nút xóa từng ảnh (ví dụ avatar)
 *   onAdded?: (photo: object) => void,     // sau khi tải lên thành công
 *   onRemoved?: (photoId: number) => void,
 * }} props
 */
export default function PhotoUploader({
  kind = "facility",
  id,
  photos = [],
  title,
  deletable = true,
  onAdded,
  onRemoved,
}) {
  const { add, remove, limit, label } = photoApiFor(kind);
  const heading = title === undefined ? `Ảnh ${label}` : title;
  const inputRef = useRef(null);

  const [pending, setPending] = useState(null); // { file, url }
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const hasRemove = typeof remove === "function";
  const full = typeof limit === "number" && photos.length >= limit;

  // Thu hồi blob URL khi rời khỏi màn hình hoặc đổi ảnh chờ.
  useEffect(() => () => { if (pending?.url) URL.revokeObjectURL(pending.url); }, [pending]);

  const clearPreview = () => {
    if (pending?.url) URL.revokeObjectURL(pending.url);
    setPending(null);
  };

  const handlePick = (e) => {
    const file = e.target.files?.[0];
    e.target.value = ""; // cho phép chọn lại chính tệp vừa bị từ chối
    setError("");
    if (!file) return;

    const message = validatePhotoFile(file);
    if (message) {
      clearPreview();
      setError(message);
      return;
    }
    clearPreview();
    setPending({ file, url: makePreviewUrl(file) });
  };

  const handleUpload = async () => {
    setBusy(true);
    setError("");
    try {
      const res = await add(id, pending.file);
      clearPreview();
      onAdded?.(res.data);
    } catch (err) {
      setError(errorText(err, label, limit));
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async (photo) => {
    setBusy(true);
    setError("");
    try {
      await remove(id, photo.id);
      onRemoved?.(photo.id);
    } catch (err) {
      setError(errorText(err, label, limit));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="photo-up">
      {heading && <h3>{heading}</h3>}
      <p className="muted small">
        JPEG, PNG hoặc WebP, tối đa {MAX_PHOTO_MB} MB mỗi ảnh
        {typeof limit === "number" ? `, không quá ${limit} ảnh` : ""}.
      </p>

      <div className="fedit__photos">
        {photos.map((photo) => (
          <div key={photo.id} className="fedit__ph">
            <img src={photo.url} alt={`Ảnh ${label} ${photo.id}`} loading="lazy" />
            {photo.is_primary && <span className="fedit__ph-tag">Chính</span>}
            {hasRemove && deletable && (
              <button
                type="button"
                className="icon-btn fedit__ph-del"
                title="Xóa ảnh"
                aria-label={`Xóa ảnh ${photo.id}`}
                disabled={busy}
                onClick={() => handleDelete(photo)}
              >
                <Icon name="x" size={14} />
              </button>
            )}
          </div>
        ))}

        {pending && (
          <div className="fedit__ph fedit__ph--pending">
            {pending.url ? (
              <img src={pending.url} alt="Xem trước ảnh mới" />
            ) : (
              <span className="fedit__ph-name">{pending.file.name}</span>
            )}
            <span className="fedit__ph-tag fedit__ph-tag--new">Mới</span>
          </div>
        )}

        {!full && !pending && (
          <button
            type="button"
            className="fedit__add"
            title="Thêm ảnh"
            aria-label="Thêm ảnh"
            onClick={() => inputRef.current?.click()}
          >
            <Icon name="plus" size={18} />
          </button>
        )}
      </div>

      {pending && (
        <div className="photo-up__actions">
          <button type="button" className="btn btn--sm btn--primary" disabled={busy} onClick={handleUpload}>
            {busy ? "Đang tải…" : "Tải lên"}
          </button>
          <button type="button" className="btn btn--sm btn--ghost" disabled={busy} onClick={clearPreview}>
            Hủy
          </button>
        </div>
      )}

      {full && !pending && (
        <p className="muted small photo-up__hint">Đã đủ {limit} ảnh cho {label} này.</p>
      )}

      {error && (
        <p className="field__err" role="alert">
          {error}
        </p>
      )}

      <input
        ref={inputRef}
        type="file"
        hidden
        accept={PHOTO_ACCEPT_ATTR}
        aria-label="Chọn tệp ảnh"
        onChange={handlePick}
      />
    </div>
  );
}
