import { useEffect, useRef, useState } from "react";
import Icon from "./ui/Icon";
import { photoApiFor } from "../services/photoService";
import { PHOTO_ACCEPT_ATTR, MAX_PHOTO_MB, validatePhotoFile } from "../utils/photoUpload";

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
  } catch { /* jsdom hoặc môi trường không hỗ trợ */ }
  return null;
}

/**
 * PhotoUploader — quản lý bộ ảnh cơ sở, sân con hoặc avatar (Epic 7).
 *
 * @param {{
 *   kind?: "facility" | "court" | "avatar",
 *   id: number,
 *   photos?: Array<{id:number,url:string,is_primary?:boolean}>,
 *   title?: string,         // null để ẩn tiêu đề
 *   deletable?: boolean,    // false để ẩn nút xóa (ví dụ avatar)
 *   onChange?: (photos: Array) => void,  // danh sách ảnh mới sau mỗi thao tác
 * }} props
 */
export default function PhotoUploader({
  kind = "facility",
  id,
  photos = [],
  title,
  deletable = true,
  onChange,
}) {
  const { add, remove, limit, label } = photoApiFor(kind);
  const heading = title === undefined ? `Ảnh ${label}` : title;
  const inputRef = useRef(null);

  const [pending, setPending] = useState(null); // { file, url }
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const hasRemove = typeof remove === "function";
  const full = typeof limit === "number" && photos.length >= limit;

  useEffect(() => () => { if (pending?.url) URL.revokeObjectURL(pending.url); }, [pending]);

  const clearPreview = () => {
    if (pending?.url) URL.revokeObjectURL(pending.url);
    setPending(null);
  };

  const handlePick = (e) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    setError("");
    if (!file) return;
    const message = validatePhotoFile(file);
    if (message) { clearPreview(); setError(message); return; }
    clearPreview();
    setPending({ file, url: makePreviewUrl(file) });
  };

  const handleUpload = async () => {
    setBusy(true);
    setError("");
    try {
      const res = await add(id, pending.file);
      clearPreview();
      // avatar trả { avatar_url } thay vì object ảnh — không push vào danh sách
      if (res.data?.avatar_url !== undefined) {
        onChange?.([{ id: "avatar", url: res.data.avatar_url }]);
      } else {
        onChange?.([...photos, res.data]);
      }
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
      // Nếu ảnh bị xóa là ảnh chính, BE tự chuyển ảnh đứng đầu còn lại thành chính.
      // FE tính lại luôn để không cần tải lại trang.
      const rest = photos.filter((p) => p.id !== photo.id);
      if (photo.is_primary && rest.length) {
        rest[0] = { ...rest[0], is_primary: true };
      }
      onChange?.(rest);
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
            {pending.url
              ? <img src={pending.url} alt="Xem trước ảnh mới" />
              : <span className="fedit__ph-name">{pending.file.name}</span>}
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

      {error && <p className="field__err" role="alert">{error}</p>}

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
