import { useEffect, useRef } from "react";
import Icon from "./ui/Icon";
import OtpInput from "./OtpInput";
import { OTP_LENGTH } from "../utils/otp";

/**
 * Khối nhập mã OTP dùng chung: dòng báo đã gửi tới email (có "Đổi email"),
 * 6 ô nhập, nút "Gửi lại mã" bị khóa trong lúc đếm ngược.
 */
export default function OtpVerify({
  lead,
  email,
  code,
  onCodeChange,
  error,
  notice,
  seconds,
  sending,
  onResend,
  onChangeEmail,
}) {
  const wrapRef = useRef(null);

  // Vào bước OTP thì đưa con trỏ vào ô đầu tiên.
  useEffect(() => {
    wrapRef.current?.querySelector("input")?.focus();
  }, []);

  const locked = seconds > 0 || sending;

  return (
    <div ref={wrapRef} className="stack" style={{ "--gap": "12px" }}>
      <p className="small ink2">
        {lead} <strong>{email}</strong>.{" "}
        <button type="button" className="link small" onClick={onChangeEmail}>
          Đổi email
        </button>
      </p>

      {error && (
        <div className="notice notice--danger" role="alert">
          <Icon name="alert" size={16} />
          {error}
        </div>
      )}
      {notice && (
        <div className="notice" role="status">
          <Icon name="info" size={16} />
          {notice}
        </div>
      )}

      <div className="field" role="group" aria-labelledby="otp-label">
        <label id="otp-label">Mã xác nhận</label>
        <OtpInput value={code} onChange={onCodeChange} length={OTP_LENGTH} invalid={Boolean(error)} />
        <div className="row" style={{ gap: 8 }}>
          <span className="small muted">Chưa nhận được mã?</span>
          <button type="button" className="link small" disabled={locked} onClick={onResend}>
            {sending ? "Đang gửi..." : seconds > 0 ? `Gửi lại mã (${seconds}s)` : "Gửi lại mã"}
          </button>
        </div>
      </div>
    </div>
  );
}
