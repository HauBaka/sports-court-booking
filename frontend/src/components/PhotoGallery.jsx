import { useMemo, useState } from "react";
import CoverImage from "./ui/CoverImage";
import PhotoLightbox from "./PhotoLightbox";
import { sortPhotos } from "../utils/photos";

// note: nhãn nhỏ đè lên góc ảnh chính, không làm khối ảnh cao thêm.
export default function PhotoGallery({ photos, name, compact = false, note }) {
  const list = useMemo(() => sortPhotos(photos), [photos]);
  const [index, setIndex] = useState(0);
  const [open, setOpen] = useState(false);
  const cls = "gallery" + (compact ? " gallery--compact" : "");

  if (list.length === 0) {
    return (
      <div className={cls}>
        <div className="gallery__empty"><CoverImage alt={`${name} chưa có ảnh`} /></div>
      </div>
    );
  }

  return (
    <div className={cls}>
      <button type="button" className="gallery__main" aria-label={`Xem lớn ảnh ${name}${note ? ` (${note})` : ""}`}
        onClick={() => setOpen(true)}>
        <CoverImage src={list[index].url} loading="eager" alt={`${name} – ảnh ${index + 1}`} />
        {note && <span className="gallery__note" aria-hidden="true">{note}</span>}
      </button>
      {/* Bản gọn luôn giữ chỗ hàng thumbnail để các sân có số ảnh khác nhau vẫn cao bằng nhau */}
      {list.length <= 1 && compact && <div className="gallery__thumbs" aria-hidden="true" />}
      {list.length > 1 && (
        <div className="gallery__thumbs" role="group" aria-label={`Các ảnh của ${name}`}>
          {list.map((p, i) => (
            <button key={p.id} type="button" className={"gallery__thumb" + (i === index ? " on" : "")}
              aria-label={`Ảnh ${i + 1}`} aria-pressed={i === index} onClick={() => setIndex(i)}>
              <CoverImage src={p.url} iconSize={18} />
            </button>
          ))}
        </div>
      )}
      {open && (
        <PhotoLightbox photos={list} index={index} name={name} onIndex={setIndex} onClose={() => setOpen(false)} />
      )}
    </div>
  );
}