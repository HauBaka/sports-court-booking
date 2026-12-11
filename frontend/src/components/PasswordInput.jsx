import { useState } from "react";

/**
 * Input mật khẩu có nút hiện/ẩn. Nhận hết props của <input>
 * (id, placeholder, value, onChange, autoComplete, aria-invalid...).
 * Dùng pattern .input-group + .btn--ghost.btn--sm.input-act của SCB.
 */
export default function PasswordInput({ className = "input", ...props }) {
  const [show, setShow] = useState(false);

  return (
    <div className="input-group">
      <input {...props} type={show ? "text" : "password"} className={className} />
      <button
        type="button"
        className="btn btn--ghost btn--sm input-act"
        onClick={() => setShow((s) => !s)}
        aria-label={show ? "Ẩn mật khẩu" : "Hiện mật khẩu"}
        tabIndex={-1}
      >
        {show ? "Ẩn" : "Hiện"}
      </button>
    </div>
  );
}
