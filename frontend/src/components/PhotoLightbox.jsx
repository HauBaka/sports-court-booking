import { useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import CoverImage from "./ui/CoverImage";
import Icon from "./ui/Icon";

const SWIPE_MIN = 50;

// Ảnh dùng object-fit: contain nên thẻ img phủ cả khung, gồm cả hai dải trống quanh ảnh.
// Chỉ coi là bấm trúng ảnh khi điểm bấm nằm trong phần ảnh thật sự hiện ra.
function hitsPicture(e) {
  const img = e.target;
  if (img.tagName !== "IMG") return true; // nút bấm, bộ đếm…: không đóng
  if (!img.naturalWidth || !img.naturalHeight) return true; // chưa tải xong
  const box = img.getBoundingClientRect();
  const scale = Math.min(box.width / img.naturalWidth, box.height / img.naturalHeight);
  const w = img.naturalWidth * scale;
  const h = img.naturalHeight * scale;
  const x = e.clientX - box.left - (box.width - w) / 2;
  const y = e.clientY - box.top - (box.height - h) / 2;
  return x >= 0 && y >= 0 && x <= w && y <= h;
}

export default function PhotoLightbox({ photos, index, name, onIndex, onClose }) {
  const boxRef = useRef(null);
  const touch = useRef(null);
  const many = photos.length > 1;
  const go = (step) => many && onIndex((index + step + photos.length) % photos.length);

  // Mở: focus vào hộp, khóa cuộn trang. Đóng: trả lại như cũ.
  useEffect(() => {
    const opener = document.activeElement;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    boxRef.current?.focus();
    return () => {
      document.body.style.overflow = overflow;
      opener?.focus?.();
    };
  }, []);

  const onKeyDown = (e) => {
    if (e.key === "Escape") onClose();
    else if (e.key === "ArrowLeft") go(-1);
    else if (e.key === "ArrowRight") go(1);
    else if (e.key === "Tab") {
      // Giữ focus trong hộp
      const btns = [...boxRef.current.querySelectorAll("button")];
      const i = btns.indexOf(document.activeElement);
      e.preventDefault();
      const next = e.shiftKey ? (i <= 0 ? btns.length - 1 : i - 1) : (i + 1) % btns.length;
      btns[next].focus();
    }
  };

  const onTouchStart = (e) => {
    const t = e.touches[0];
    // Đang phóng to thì kéo ngang là để xem chỗ khác của ảnh, không phải đổi ảnh
    const zoomed = (window.visualViewport?.scale ?? 1) > 1;
    touch.current = e.touches.length === 1 && !zoomed ? { x: t.clientX, y: t.clientY } : null;
  };
  const onTouchEnd = (e) => {
    if (!touch.current) return;
    const dx = e.changedTouches[0].clientX - touch.current.x;
    const dy = e.changedTouches[0].clientY - touch.current.y;
    touch.current = null;
    if (Math.abs(dx) >= SWIPE_MIN && Math.abs(dx) > Math.abs(dy)) go(dx < 0 ? 1 : -1);
  };

  return createPortal(
    <div className="lightbox" role="dialog" aria-modal="true" aria-label={`Ảnh ${name}`}
      tabIndex={-1} ref={boxRef} onKeyDown={onKeyDown}
      onClick={(e) => (e.target === e.currentTarget || !hitsPicture(e)) && onClose()}
      onTouchStart={onTouchStart} onTouchEnd={onTouchEnd}>
      <div className="lightbox__stage">
        <CoverImage src={photos[index].url} loading="eager"
          alt={`${name} – ảnh ${index + 1}/${photos.length}`} />
      </div>
      <button type="button" className="lightbox__btn lightbox__btn--close" aria-label="Đóng" onClick={onClose}>
        <Icon name="x" />
      </button>
      {many && (
        <>
          <button type="button" className="lightbox__btn lightbox__btn--prev" aria-label="Ảnh trước" onClick={() => go(-1)}>
            <Icon name="chevL" />
          </button>
          <button type="button" className="lightbox__btn lightbox__btn--next" aria-label="Ảnh sau" onClick={() => go(1)}>
            <Icon name="chevR" />
          </button>
          <span className="lightbox__count" aria-live="polite">{index + 1}/{photos.length}</span>
        </>
      )}
    </div>,
    document.body
  );
}
