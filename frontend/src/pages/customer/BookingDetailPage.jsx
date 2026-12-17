import { useEffect, useRef, useState } from "react";
import { Link, useParams } from "react-router-dom";
import Icon from "../../components/ui/Icon";
import StatusBadge from "../../components/ui/StatusBadge";
import { formatVnd, formatTime } from "../../utils/format";
import { getBookingDetail, getCancelPreview, cancelBooking, submitReview } from "../../services/bookingService";
import { useUser } from "../../context/UserContext";
import { useRole } from "../../context/RoleContext";
import "../../styles/my-bookings.css";

// ─── Helpers ─────────────────────────────────────────────────
const WD_LONG = ["Chủ nhật", "Thứ Hai", "Thứ Ba", "Thứ Tư", "Thứ Năm", "Thứ Sáu", "Thứ Bảy"];

function longDay(iso) {
  const [y, m, d] = iso.split("-").map(Number);
  const date = new Date(y, m - 1, d);
  return `${WD_LONG[date.getDay()]}, ${d}/${m}/${y}`;
}

// ─── Thanh hoàn cọc (dữ liệu từ API cancel-preview) ─────────
function RefundTrack({ hoursUntilStart, refundPct }) {
  const hours = hoursUntilStart ?? 0;
  const pos = Math.min(1, Math.max(0, hours / 48));
  const zones = [
    { label: "0%",  flex: 12, activeWhen: refundPct === 0  },
    { label: "50%", flex: 12, activeWhen: refundPct === 50 },
    { label: "80%", flex: 24, activeWhen: refundPct === 80 },
  ];

  return (
    <div className="rtrack" aria-label={`Còn ${Math.floor(hours)} giờ đến giờ chơi, hoàn ${refundPct}% cọc`}>
      <div className="rtrack__head">
        <span>Còn <b className="mono">{Math.floor(hours)} giờ</b> đến giờ chơi</span>
        <b className="rtrack__pct">
          Hoàn {refundPct}%
          <span className="mybk-tip">
            <button type="button" className="mybk-tip__btn" aria-label="Giải thích chính sách hoàn cọc">?</button>
            <span className="mybk-tip__body" role="tooltip">
              Hủy trước 24 giờ hoàn 80% cọc, từ 12 đến dưới 24 giờ hoàn 50%, dưới 12 giờ không hoàn.
            </span>
          </span>
        </b>
      </div>

      <div className="rtrack__bar">
        {zones.map((z, i) => (
          <span key={i} className={`rtrack__zone${z.activeWhen ? " on" : ""}`} style={{ flex: z.flex }} />
        ))}
        <i className="rtrack__knob" style={{ left: `${pos * 100}%` }} />
      </div>

      <div className="rtrack__labels">
        {zones.map((z, i) => (
          <span key={i} className={z.activeWhen ? "on" : ""} style={{ flex: z.flex }}>{z.label}</span>
        ))}
      </div>

      <div className="rtrack__ticks">
        <span>0 giờ</span>
        <span style={{ left: "25%" }}>12</span>
        <span style={{ left: "50%" }}>24</span>
        <span style={{ left: "100%" }}>48+</span>
      </div>
    </div>
  );
}

// ─── Chọn sao ────────────────────────────────────────────────
function StarPicker({ value, onChange, disabled }) {
  const [hovered, setHovered] = useState(0);
  const display = hovered || value;
  return (
    <div className="rev-stars" role="radiogroup" aria-label="Chọn số sao">
      {[1, 2, 3, 4, 5].map((n) => (
        <button
          key={n}
          type="button"
          role="radio"
          className={`rev-star${display >= n ? " on" : ""}`}
          aria-label={`${n} sao`}
          aria-checked={value === n}
          disabled={disabled}
          onClick={() => onChange(n)}
          onMouseEnter={() => setHovered(n)}
          onMouseLeave={() => setHovered(0)}
        >
          <Icon name="star" size={28} fill={display >= n} />
        </button>
      ))}
    </div>
  );
}

// ─── Form + hiển thị đánh giá ────────────────────────────────
/**
 * Hiển thị khi đơn COMPLETED và isMine.
 * - Nếu booking.review === null: hiện form.
 * - Nếu booking.review có dữ liệu: hiện nội dung đánh giá.
 * onReviewed(review) gọi khi submit thành công để cập nhật state cha.
 */
function ReviewSection({ booking, onReviewed }) {
  const [rating, setRating] = useState(0);
  const [comment, setComment] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  const existing = booking.review;

  // Đơn đã đánh giá: hiện nội dung
  if (existing) {
    return (
      <div className="bkd-card">
        <h3>Đánh giá của bạn</h3>
        <div className="rev-submitted">
          <div className="rev-submitted__stars" aria-label={`${existing.rating} sao`}>
            {[1, 2, 3, 4, 5].map((n) => (
              <Icon key={n} name="star" size={18} fill={existing.rating >= n} />
            ))}
          </div>
          <div className="rev-submitted__body">
            <span className="rev-submitted__meta">
              {new Date(existing.created_at).toLocaleDateString("vi-VN", {
                day: "2-digit", month: "2-digit", year: "numeric",
              })}
            </span>
            {existing.comment
              ? <p className="rev-submitted__comment">{existing.comment}</p>
              : <p className="rev-submitted__none">Không có nhận xét.</p>
            }
          </div>
        </div>
      </div>
    );
  }

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (rating === 0) { setError("Vui lòng chọn số sao."); return; }
    setSubmitting(true);
    setError("");
    try {
      const payload = { rating, comment: comment.trim() || null };
      const res = await submitReview(booking.id, payload);
      onReviewed(res.data);
    } catch (err) {
      if (err?.code === "REVIEW_ALREADY_EXISTS") {
        setError("Đơn này đã được đánh giá. Vui lòng tải lại trang.");
      } else {
        setError(err?.message || "Gửi đánh giá không thành công. Vui lòng thử lại.");
      }
      setSubmitting(false);
    }
  };

  return (
    <div className="bkd-card">
      <h3>Đánh giá buổi chơi</h3>
      <form onSubmit={handleSubmit} noValidate>
        <StarPicker value={rating} onChange={(v) => { setRating(v); setError(""); }} disabled={submitting} />

        <div className="field" style={{ marginBottom: 16 }}>
          <label className="label" htmlFor="rev-comment">Nhận xét (tùy chọn)</label>
          <textarea
            id="rev-comment"
            className="textarea"
            rows={3}
            value={comment}
            onChange={(e) => setComment(e.target.value)}
            placeholder="Chia sẻ trải nghiệm của bạn..."
            maxLength={1000}
            disabled={submitting}
          />
          <p className="field__hint" style={{ textAlign: "right" }}>
            {comment.trim().length}/1000
          </p>
        </div>

        {error && (
          <p className="small" style={{ color: "var(--danger)", marginBottom: 12 }} role="alert">
            {error}
          </p>
        )}

        <button className="btn btn--primary" type="submit" disabled={submitting || rating === 0}>
          {submitting ? "Đang gửi..." : "Gửi đánh giá"}
        </button>
      </form>
    </div>
  );
}

// ─── Modal hủy ───────────────────────────────────────────────
function CancelModal({ bookingId, depositStatus, onClose, onDone }) {
  const [preview, setPreview] = useState(null);
  const [previewStatus, setPreviewStatus] = useState("loading");
  const [reason, setReason] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState("");

  const [previewError, setPreviewError] = useState("");

  // Fetch cancel-preview khi modal mở
  useEffect(() => {
    let cancelled = false;
    getCancelPreview(bookingId)
      .then((res) => { if (!cancelled) { setPreview(res.data); setPreviewStatus("ready"); } })
      .catch((err) => {
        if (!cancelled) {
          setPreviewError(err.message || "Không tải được thông tin hoàn cọc.");
          setPreviewStatus("error");
        }
      });
    return () => { cancelled = true; };
  }, [bookingId]);

  const handleConfirm = async () => {
    if (!reason.trim()) { setSubmitError("Vui lòng nhập lý do hủy."); return; }
    setSubmitting(true);
    setSubmitError("");
    try {
      await cancelBooking(bookingId, reason.trim());
      onDone();
    } catch (err) {
      setSubmitError(err.message || "Hủy không thành công. Vui lòng thử lại.");
    } finally {
      setSubmitting(false);
    }
  };

  // Esc đóng modal, đưa focus vào modal khi mở
  const modalRef = useRef(null);

  useEffect(() => {
    const onKey = (e) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    // Chuyển focus vào modal khi mở
    modalRef.current?.focus();
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div
      className="mybk-modal-back"
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <div
        className="mybk-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="cancel-title"
        ref={modalRef}
        tabIndex={-1}
        style={{ outline: "none" }}
      >
        <h2 id="cancel-title">Hủy đặt sân?</h2>

        {/* Preview loading / error */}
        {previewStatus === "loading" && <p className="muted small">Đang tính chính sách hoàn cọc...</p>}
        {previewStatus === "error" && (
          <p className="small" style={{ color: "var(--danger)" }} role="alert">{previewError}</p>
        )}

        {/* Preview ready */}
        {previewStatus === "ready" && preview && depositStatus === "DEPOSITED" && (
          <>
            <RefundTrack
              hoursUntilStart={preview.cancellation_evaluation?.hours_until_start}
              refundPct={preview.cancellation_evaluation?.refund_percentage ?? 0}
            />
            <dl className="bkd-kv">
              <dt>Tiền cọc đã trả</dt>
              <dd>{formatVnd(preview.deposit_amount_paid)}</dd>
              <dt>Hoàn vào ví của bạn</dt>
              <dd style={{ color: "var(--accent)" }}>{formatVnd(preview.financial_result?.refund_amount_to_player ?? 0)}</dd>
              <dt>Chuyển cho chủ sân</dt>
              <dd>{formatVnd(preview.financial_result?.penalty_amount_to_facility ?? 0)}</dd>
            </dl>
            {preview.financial_result?.customer_display_message && (
              <p className="small muted" style={{ marginTop: 12 }}>
                {preview.financial_result.customer_display_message}
              </p>
            )}
          </>
        )}

        {previewStatus === "ready" && depositStatus === "PENDING_DEPOSIT" && (
          <p className="ink2">Đơn chưa đặt cọc, hủy sẽ không trừ tiền.</p>
        )}

        {/* Lý do hủy */}
        <div className="field" style={{ marginTop: 16 }}>
          <label className="label" htmlFor="cancel-reason">Lý do hủy *</label>
          <textarea
            id="cancel-reason"
            className="textarea"
            rows={3}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="Vui lòng cho chúng tôi biết lý do bạn hủy..."
            maxLength={500}
          />
        </div>

        {submitError && (
          <p className="small" style={{ color: "var(--danger)", marginTop: 8 }} role="alert">
            {submitError}
          </p>
        )}

        <div className="mybk-modal__foot">
          <button className="btn btn--ghost" type="button" onClick={onClose} disabled={submitting}>
            Giữ đơn
          </button>
          <button
            className="btn btn--danger"
            type="button"
            onClick={handleConfirm}
            disabled={submitting || !reason.trim() || previewStatus === "error"}
          >
            {submitting ? "Đang xử lý..." : "Xác nhận hủy"}
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── Trang chi tiết ──────────────────────────────────────────
export default function BookingDetailPage() {
  const { id } = useParams();
  const { user, fetchUser } = useUser();
  const { role } = useRole();

  const [booking, setBooking] = useState(null);
  const [fetchStatus, setFetchStatus] = useState("loading"); // "loading"|"ready"|"error"
  const [fetchError, setFetchError] = useState("");
  const [cancelOpen, setCancelOpen] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setFetchStatus("loading");
    getBookingDetail(id)
      .then((res) => {
        if (cancelled) return;
        setBooking(res.data);
        setFetchStatus("ready");
      })
      .catch((err) => {
        if (cancelled) return;
        setFetchError(err.message || "Không tải được thông tin đơn.");
        setFetchStatus("error");
      });
    return () => { cancelled = true; };
  }, [id]);

  // ── Loading ──
  if (fetchStatus === "loading") {
    return (
      <main className="page">
        <div className="wrap bkd-page">
          <div style={{ padding: "60px 0", textAlign: "center", color: "var(--muted)" }}>
            <p>Đang tải...</p>
          </div>
        </div>
      </main>
    );
  }

  // ── Error ──
  if (fetchStatus === "error") {
    return (
      <main className="page">
        <div className="wrap bkd-page">
          <div className="mybk-empty">
            <p style={{ color: "var(--danger)", marginBottom: 12 }} role="alert">{fetchError}</p>
            <Link className="btn btn--sm" to="/bookings">← Lịch đặt</Link>
          </div>
        </div>
      </main>
    );
  }

  // ── Render ──
  const status   = booking.status;
  // Nút hủy: chỉ hiện với PENDING_DEPOSIT / DEPOSITED và chưa tới giờ chơi (spec 4.1)
  const notStarted = booking.start_at ? new Date(booking.start_at) > new Date() : true;
  // Owner chỉ thao tác trên đơn mình đặt; đơn của khách tại cơ sở mình xử lý ở /owner/bookings.
  // Chưa tải xong user thì ẩn thao tác, tránh nháy nút rồi mất.
  const isOwner = role === "owner";
  const isMine = !isOwner || (user != null && booking.user_id === user.id);
  const isGuestAtMyFacility = isOwner && user != null && booking.user_id !== user.id;
  const canCancel = isMine && ["PENDING_DEPOSIT", "DEPOSITED"].includes(status) && notStarted;

  // Tính time_range từ slots nếu có
  const slotTimes = booking.slots?.length
    ? `${formatTime(booking.slots[0].start_time)}–${formatTime(booking.slots[booking.slots.length - 1].end_time)}`
    : "";

  const steps = [
    { label: "Tạo đơn", done: true },
    {
      label: "Đặt cọc 30% từ ví",
      done: ["DEPOSITED", "COMPLETED"].includes(status),
    },
    status === "CANCELLED"
      ? { label: booking.cancel_reason ? `Đã hủy · ${booking.cancel_reason}` : "Đã hủy", bad: true }
      : { label: "Chơi xong, chủ sân xác nhận", done: status === "COMPLETED" },
  ];

  return (
    <main className="page">
      <div className="wrap bkd-page">
        {/* Head */}
        <div className="bkd-head">
          <div>
            <div className="bkd-breadcrumb">
              <Link to="/bookings">Lịch đặt</Link>
              <Icon name="chevR" size={13} />
              <span>#{booking.id}</span>
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
              <h1>{booking.facility_name}</h1>
              <StatusBadge status={status} />
            </div>
            <p style={{ margin: "6px 0 0", fontSize: 13, color: "var(--muted)" }}>
              {booking.court_name}
              {booking.play_date && <> · {longDay(booking.play_date)}</>}
              {slotTimes && <> · <span className="mono">{slotTimes}</span></>}
            </p>
          </div>

          <div className="bkd-head-actions">
            {isGuestAtMyFacility && (
              <Link className="btn" to="/owner/bookings">
                Đơn của khách tại cơ sở bạn · Xem ở trang chủ sân
              </Link>
            )}
            {isMine && status === "PENDING_DEPOSIT" && (
              <Link
                className="btn btn--primary"
                to={`/bookings/${booking.id}/deposit`}
                state={{
                  // Remap từ shape spec 3.6 → shape spec 3.3 mà DepositPage chờ
                  booking: {
                    booking_id:               booking.id,
                    court_name:               booking.court_name,
                    play_date:                booking.play_date,
                    total_amount:             booking.pricing_summary?.total_amount ?? 0,
                    deposit_amount_required:  booking.pricing_summary?.deposit_amount ?? 0,
                    hold_expires_at:          booking.hold_expires_at,
                  },
                }}
              >
                Đặt cọc ngay
              </Link>
            )}
            {canCancel && (
              <button className="btn btn--danger" type="button" onClick={() => setCancelOpen(true)}>
                Hủy đặt sân
              </button>
            )}
          </div>
        </div>

        {/* Body: 2 cột */}
        <div className="bkd-split">

          {/* Cột trái: chi tiết tiền */}
          <div>
            <div className="bkd-card">
              <h2>Chi tiết thanh toán</h2>
              {/* Từng khung giờ */}
              {(booking.slots ?? []).map((s) => (
                <div key={s.time_slot_id} className="bkd-bill-row">
                  <span>
                    {formatTime(s.start_time)}–{formatTime(s.end_time)}
                    <small>
                      {formatVnd(s.base_price)}
                      {s.multiplier !== 1 && ` × ${Number(s.multiplier).toFixed(2)}`}
                    </small>
                  </span>
                  <span className="bkd-bill-num">{formatVnd(s.final_price)}</span>
                </div>
              ))}

              {/* Dịch vụ đi kèm */}
              {(booking.services ?? []).map((s) => (
                <div key={s.service_id} className="bkd-bill-row">
                  <span>
                    {s.name}
                    <small>{s.quantity} × {formatVnd(s.unit_price)}</small>
                  </span>
                  <span className="bkd-bill-num">{formatVnd(s.total_price)}</span>
                </div>
              ))}

              {/* Tổng */}
              <div className="bkd-bill-total">
                <span>Tổng tiền</span>
                <b>{formatVnd(booking.pricing_summary?.total_amount ?? 0)}</b>
              </div>

              <dl className="bkd-kv">
                <dt>Tiền cọc 30%</dt>
                <dd>{formatVnd(booking.pricing_summary?.deposit_amount ?? 0)}</dd>
                <dt>Còn lại trả tại sân</dt>
                <dd>{formatVnd(booking.pricing_summary?.remaining_amount_due_at_court ?? 0)}</dd>
              </dl>
            </div>

            {/* Đánh giá: chỉ hiện cho chủ đơn khi COMPLETED */}
            {status === "COMPLETED" && isMine && (
              <ReviewSection
                booking={booking}
                onReviewed={(review) => setBooking((b) => ({ ...b, review }))}
              />
            )}
          </div>

          {/* Cột phải */}
          <aside>
            {/* Timeline */}
            <div className="bkd-card">
              <h3>Trạng thái đơn</h3>
              <ol className="bkd-timeline">
                {steps.map((step, i) => (
                  <li key={i} className={step.done ? "done" : step.bad ? "bad" : ""}>
                    {step.label}
                    {step.at && <small>{step.at}</small>}
                  </li>
                ))}
              </ol>
            </div>
          </aside>
        </div>

        {/* Modal hủy */}
        {cancelOpen && (
          <CancelModal
            bookingId={booking.id}
            depositStatus={status}
            onClose={() => setCancelOpen(false)}
            onDone={() => {
              setCancelOpen(false);
              fetchUser(); // cập nhật số dư ví trên navbar
              // Cập nhật status local ngay, reload lại từ API
              setBooking((b) => ({ ...b, status: "CANCELLED" }));
              getBookingDetail(id)
                .then((res) => { setBooking(res.data); setFetchStatus("ready"); })
                .catch(() => {
                  // Reload lỗi nhưng hủy đã thành công — giữ nguyên trang với status đã cập nhật
                  setFetchStatus("ready");
                });
            }}
          />
        )}
      </div>
    </main>
  );
}
