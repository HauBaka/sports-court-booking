import { useState } from "react";
import Icon from "./Icon";

// Phủ kín khung cha. Khung cha phải có position: relative và kích thước cố định.
export default function CoverImage({ src, ...rest }) {
  // key: đổi src thì bỏ trạng thái tải/lỗi của ảnh cũ
  return <CoverImageInner key={src ?? "none"} src={src} {...rest} />;
}

function CoverImageInner({ src, alt = "", iconSize = 40, loading = "lazy" }) {
  const [status, setStatus] = useState(src ? "loading" : "error");

  if (status === "error") {
    return (
      <div
        className="cover__ph"
        data-testid="cover-placeholder"
        role={alt ? "img" : undefined}
        aria-label={alt || undefined}
      >
        <Icon name="court" size={iconSize} />
      </div>
    );
  }

  return (
    <>
      {status === "loading" && <div className="skel cover__skel" data-testid="cover-skeleton" />}
      <img
        className="cover__img"
        src={src}
        alt={alt}
        loading={loading}
        onLoad={() => setStatus("ready")}
        onError={() => setStatus("error")}
      />
    </>
  );
}
