import { useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import CoverImage from "./ui/CoverImage";
import Icon from "./ui/Icon";

const SWIPE_MIN = 50;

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
    touch.current = e.touches.length === 1 ? { x: t.clientX, y: t.clientY } : null;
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
      onClick={(e) => e.target === e.currentTarget && onClose()}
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
