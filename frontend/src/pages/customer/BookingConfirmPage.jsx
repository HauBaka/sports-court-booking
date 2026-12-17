import { useState, useEffect, useRef } from "react";
import { useLocation, useNavigate, useNavigationType, Link, Navigate } from "react-router-dom";
import { calculatePrice, createBooking } from "../../services/bookingService";
import { formatTime, formatVnd } from "../../utils/format";
import Icon from "../../components/ui/Icon";
import BookingSteps from "../../components/ui/BookingSteps";

// ─────────────────────────────────────────────────────────────────
//  Helpers
// ─────────────────────────────────────────────────────────────────
function isoToDisplay(dateStr) {
  const d = new Date(dateStr + "T00:00:00");
  const days = ["CN", "T2", "T3", "T4", "T5", "T6", "T7"];
  const dow = days[d.getDay()];
  return `${dow}, ${d.getDate()}/${d.getMonth() + 1}`;
}

function secondsUntil(isoStr) {
  return Math.max(0, Math.floor((new Date(isoStr) - Date.now()) / 1000));
}
function formatCountdown(secs) {
  const m = String(Math.floor(secs / 60)).padStart(2, "0");
  const s = String(secs % 60).padStart(2, "0");
  return `${m}:${s}`;
}

// ─────────────────────────────────────────────────────────────────
//  COMPONENT
// ─────────────────────────────────────────────────────────────────
export default function BookingConfirmPage() {
  const { state } = useLocation();
  const navType = useNavigationType(); // phải gọi trước mọi return

  // Đã giữ chỗ ở entry này rồi → không cho đặt lại
  if (state?.bookedId) {
    if (navType !== "REPLACE") {
      return <Navigate to={`/bookings/${state.bookedId}`} replace />;
    }
    return <BookedView booking={state.booking} priceData={state.priceData} />;
  }

  // Nếu truy cập trực tiếp không có state → về trang tìm sân
  if (!state?.courtId || !state?.playDate || !state?.timeSlotIds?.length) {
    return (
      <main className="page"><div className="wrap" style={{ maxWidth: 560 }}>
        <div className="notice notice--danger" role="alert">
          <Icon name="alert" size={16} />Không có thông tin đặt sân. Vui lòng chọn lại.
        </div>
        <p><Link to="/courts" className="link">Về trang tìm sân</Link></p>
      </div></main>
    );
  }

  const { courtId, playDate, timeSlotIds, services = [], facilityId } = state;

  return (
    <ConfirmFlow
      courtId={courtId}
      playDate={playDate}
      timeSlotIds={timeSlotIds}
      services={services}
      facilityId={facilityId}
    />
  );
}

// ─────────────────────────────────────────────────────────────────
//  Flow confirm → booked (tách riêng để tránh hooks trong if)
// ─────────────────────────────────────────────────────────────────
function ConfirmFlow({ courtId, playDate, timeSlotIds, services, facilityId }) {
  const navigate = useNavigate();
  const location = useLocation();
  // ── Tính giá ──
  const [priceData, setPriceData]     = useState(null);
  const [priceStatus, setPriceStatus] = useState("loading");
  const [priceError, setPriceError]   = useState("");

  useEffect(() => {
    let cancelled = false;
    setPriceStatus("loading");
    calculatePrice({ court_id: courtId, play_date: playDate, time_slot_ids: timeSlotIds, services })
      .then((res) => { if (!cancelled) { setPriceData(res.data); setPriceStatus("ready"); } })
      .catch((err) => { if (!cancelled) { setPriceError(err.message || "Không tính được giá."); setPriceStatus("error"); } });
    return () => { cancelled = true; };
  }, [courtId, playDate, timeSlotIds]);

  // ── Đặt sân ──
  const [bookingLoading, setBookingLoading] = useState(false);
  const [bookingError, setBookingError]   = useState("");

  // Người dùng rời trang lúc đang gửi thì bỏ qua phản hồi, không kéo họ quay lại
  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    return () => { mountedRef.current = false; };
  }, []);

  const handleBook = async () => {
    if (bookingLoading) return; // chặn bấm đúp
    setBookingLoading(true);
    setBookingError("");
    try {
      const res = await createBooking({
        court_id: courtId,
        play_date: playDate,
        time_slot_ids: timeSlotIds,
        services,
      });
      if (!mountedRef.current) return;
      // Xoá dữ liệu đặt tạm khỏi history: Back/Forward/F5 sẽ chuyển tới đơn này
      navigate(location.pathname, {
        replace: true,
        state: { bookedId: res.data.booking_id, booking: res.data, priceData },
      });
    } catch (err) {
      if (!mountedRef.current) return;
      if (err.code === "SLOT_ALREADY_BOOKED") {
        setBookingError("SLOT_ALREADY_BOOKED");
      } else if (err.code === "CANNOT_BOOK_OWN_FACILITY") {
        setBookingError("Bạn không thể đặt sân tại cơ sở của chính mình. Hãy chọn sân ở cơ sở khác.");
      } else {
        // NETWORK_ERROR, 5xx...: lỗi tạm thời, vẫn cho thử lại
        setBookingError(err.message || "Đặt sân thất bại. Vui lòng thử lại.");
      }
    } finally {
      if (mountedRef.current) setBookingLoading(false);
    }
  };

  // ── Render: loading giá ──
  if (priceStatus === "loading") {
    return (
      <main className="page"><div className="wrap" style={{ maxWidth: 560 }}>
        <p className="muted" aria-busy="true">Đang tính giá...</p>
        <div className="skel" style={{ height: 320 }} />
      </div></main>
    );
  }

  // ── Render: lỗi tính giá ──
  if (priceStatus === "error") {
    return (
      <main className="page"><div className="wrap" style={{ maxWidth: 560 }}>
        <div className="notice notice--danger" role="alert">
          <Icon name="alert" size={16} />{priceError}
        </div>
        <p><button className="link" type="button" onClick={() => navigate(-1)}>← Quay lại</button></p>
      </div></main>
    );
  }
  const slotTaken = bookingError === "SLOT_ALREADY_BOOKED";

  // 409: về trang sân, đúng sân và ngày đã chọn, để lưới khung giờ tải lại
  const backToSlots = () => {
    if (facilityId) {
      navigate(`/courts/${facilityId}`, { replace: true, state: { courtId, playDate } });
    } else {
      navigate(-1); // state cũ không có facilityId
    }
  };
  // ── Render: màn xác nhận ──
  const { pricing_summary: summary, deposit_policy: policy, user_wallet_status: walletStatus } = priceData;

  return (
    <main className="page"><div className="wrap" style={{ maxWidth: 560 }}>
      <div className="crumbs">
        <button className="link" type="button" onClick={() => navigate(-1)}>← Quay lại</button>
      </div>
      <BookingSteps at={0} />

      <div className="card">
        <h2>Xác nhận đặt sân</h2>

        {/* Thông tin chung */}
        <dl className="kv" style={{ marginTop: 16 }}>
          <dt>Sân</dt><dd>{priceData.court_name}</dd>
          <dt>Cơ sở</dt><dd>{priceData.facility_name}</dd>
          <dt>Ngày</dt><dd>{isoToDisplay(priceData.play_date)}</dd>
          <dt>Giờ</dt><dd className="mono">{priceData.time_range}</dd>
        </dl>
        <hr className="divider" />

        {/* Chi tiết từng khung */}
        <h3>Chi tiết khung giờ</h3>
        {priceData.slots_breakdown.map((s) => (
          <div key={s.time_slot_id} className="bill-row">
            <span>
              {formatTime(s.start_time)} – {formatTime(s.end_time)}
              <small>{s.applied_rule}{s.multiplier !== 1 && ` ×${s.multiplier.toFixed(2)}`}</small>
            </span>
            <span className="num">{formatVnd(s.final_price)}</span>
          </div>
        ))}
        <div className="bill-row">
          <span>Tổng tiền sân</span>
          <span className="num">{formatVnd(summary.subtotal)}</span>
        </div>
        {summary.service_total > 0 && (
          <div className="bill-row">
            <span>Dịch vụ</span>
            <span className="num">{formatVnd(summary.service_total)}</span>
          </div>
        )}

        {/* Tổng */}
        <div className="bill-total">
          <span className="muted">Tổng cộng</span>
          <b>{formatVnd(summary.grand_total_amount)}</b>
        </div>
        <dl className="kv small" style={{ marginTop: 10 }}>
          <dt>Cọc ngay qua ví ({policy.deposit_percentage}%)</dt>
          <dd className="num">{formatVnd(policy.deposit_amount_required)}</dd>
          <dt>Thanh toán tại sân</dt>
          <dd className="num">{formatVnd(policy.remaining_amount_due_at_court)}</dd>
        </dl>

        {/* Trạng thái ví */}
        <div className={"notice " + (walletStatus.is_balance_sufficient ? "notice--ok" : "notice--warn")} style={{ marginTop: 16 }}>
          <Icon name="wallet" size={16} />
          <span>
            Số dư ví: <strong>{formatVnd(walletStatus.current_balance)}</strong>
            {walletStatus.is_balance_sufficient
              ? ` · Đủ số dư · Còn lại ${formatVnd(walletStatus.balance_after_deposit)}`
              : " · Số dư không đủ để đặt cọc"}
          </span>
        </div>

        {/* Lỗi tạm thời: vẫn giữ nút để thử lại */}
        {bookingError && !slotTaken && (
          <div className="notice notice--danger" role="alert" style={{ marginTop: 12 }}>
            <Icon name="alert" size={16} />{bookingError}
          </div>
        )}

        {/* 409: ẩn nút, gợi ý chọn lại */}
        {slotTaken && (
          <div className="notice notice--danger" role="alert" style={{ marginTop: 12 }}>
            <Icon name="alert" size={16} />
            <span>
              Có khung giờ vừa bị người khác đặt mất. Vui lòng chọn lại.
              {" "}Nếu bạn vừa bấm đặt lúc mạng chập chờn, đơn có thể đã được tạo: xem{" "}
              <Link to="/bookings" className="link">Lịch đặt của tôi</Link>.
            </span>
            <button className="btn btn--sm" type="button" onClick={backToSlots}>
              Quay lại chọn khung giờ
            </button>
          </div>
        )}

        {/* Nút đặt: chỉ ẩn khi 409 */}
        {!slotTaken && (
          <button
            className="btn btn--primary btn--block btn--lg"
            style={{ marginTop: 16 }}
            type="button"
            onClick={handleBook}
            disabled={bookingLoading || !walletStatus.is_balance_sufficient}
          >
            {bookingLoading ? "Đang đặt..." : "Xác nhận đặt sân & cọc"}
          </button>
        )}
      </div>
    </div></main>
  );
}
// ─────────────────────────────────────────────────────────────────
//  Màn giữ chỗ thành công
// ─────────────────────────────────────────────────────────────────
function BookedView({ booking, priceData }) {
  const navigate = useNavigate();
  // Khởi tạo đúng ngay từ đầu, tránh nháy "Đã hết thời gian" khi countdown = 0
  const [countdown, setCountdown] = useState(() => secondsUntil(booking.hold_expires_at));

  useEffect(() => {
    const timer = setInterval(() => setCountdown(secondsUntil(booking.hold_expires_at)), 1000);
    return () => clearInterval(timer);
  }, [booking.hold_expires_at]);

  return (
    <main className="page"><div className="wrap" style={{ maxWidth: 560 }}>
      <BookingSteps at={1} />
      <div className="success">
        <div className="success__icon" aria-hidden="true">
          <svg viewBox="0 0 52 52"><circle className="sc-ring" cx="26" cy="26" r="24" /><path className="sc-check" d="M15.5 27l7 7 14-15" /></svg>
        </div>
        <h2>Giữ chỗ thành công!</h2>
        <p className="muted">Vui lòng thanh toán cọc trước khi hết giờ</p>

        <div className="card" style={{ margin: "24px 0 16px", textAlign: "left" }}>
          <dl className="kv">
            <dt>Mã đặt sân</dt><dd className="mono">#{booking.booking_id}</dd>
            <dt>Sân</dt><dd>{booking.court_name ?? priceData?.court_name}</dd>
            <dt>Ngày</dt><dd>{isoToDisplay(booking.play_date)}</dd>
            <dt>Tiền cọc</dt><dd className="num">{formatVnd(booking.deposit_amount_required)}</dd>
          </dl>
        </div>

        <div className={"timer" + (countdown <= 60 ? " urgent" : "")}>
          <i />Hết hạn sau {formatCountdown(countdown)}
        </div>

        {countdown === 0 && (
          <div className="notice notice--danger" role="alert" style={{ marginTop: 16 }}>
            <Icon name="alert" size={16} />Đã hết thời gian giữ chỗ. Vui lòng đặt lại.
          </div>
        )}

        <div className="row" style={{ justifyContent: "center", marginTop: 20 }}>
          <button
            className="btn btn--primary"
            type="button"
            disabled={countdown === 0}
            onClick={() => navigate(`/bookings/${booking.booking_id}/deposit`, { state: { booking, priceData } })}
          >
            Thanh toán cọc ngay
          </button>
          <button className="btn" type="button" onClick={() => navigate("/courts")}>
            Về trang tìm sân
          </button>
        </div>
      </div>
    </div></main>
  );
}