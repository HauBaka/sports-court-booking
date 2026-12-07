import { useState, useEffect, useRef, useCallback } from "react";
import { useParams, useNavigate, useLocation, Link } from "react-router-dom";
import { depositBooking, getBookingDetail } from "../../services/bookingService";
import { useUser } from "../../context/UserContext";
import { formatVnd } from "../../utils/format";
import Icon from "../../components/ui/Icon";
import BookingSteps from "../../components/ui/BookingSteps";

function secondsUntil(isoStr) {
  return Math.max(0, Math.floor((new Date(isoStr) - Date.now()) / 1000));
}
function formatCountdown(secs) {
  const m = String(Math.floor(secs / 60)).padStart(2, "0");
  const s = String(secs % 60).padStart(2, "0");
  return `${m}:${s}`;
}

// Đổi response chi tiết đơn (spec 3.6) về cùng dạng với response tạo đơn (spec 3.3)
const toBooking = (d) => ({
  booking_id: d.id,
  court_name: d.court_name,
  facility_name: d.facility_name,
  play_date: d.play_date,
  status: d.status,
  total_amount: d.pricing_summary.total_amount,
  deposit_amount_required: d.pricing_summary.deposit_amount,
  hold_expires_at: d.hold_expires_at,
});

export default function DepositPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { state } = useLocation();
  const { fetchUser } = useUser();

  // Dữ liệu đơn và giá truyền từ BookingConfirmPage qua navigate state
  const stateBooking = state?.booking;    // response data từ POST /bookings (3.3)
  const priceData = state?.priceData;     // response data từ POST /bookings/calculate-price (3.2)

  // Mở link trực tiếp (không có state) → lấy đơn từ API
  const [fetched, setFetched] = useState({ id: null, booking: null, error: "" });

  useEffect(() => {
    if (stateBooking) return;
    let cancelled = false;
    getBookingDetail(id)
      .then((res) => {
        if (!cancelled) setFetched({ id, booking: toBooking(res.data), error: "" });
      })
      .catch((err) => {
        if (!cancelled) setFetched({ id, booking: null, error: err.message || "Không tải được đơn đặt sân." });
      });
    return () => { cancelled = true; };
  }, [id, stateBooking]);

  const current = fetched.id === id ? fetched : null;
  const booking = stateBooking ?? current?.booking;

  if (!booking) {
    return (
      <main className="page"><div className="wrap" style={{ maxWidth: 560 }}>
        {current?.error ? (
          <div className="notice notice--danger" role="alert">
            <Icon name="alert" size={16} />{current.error}
          </div>
        ) : (
          <p className="muted" aria-busy="true">Đang tải đơn đặt sân...</p>
        )}
        <p><Link to="/courts" className="link">Về trang tìm sân</Link></p>
      </div></main>
    );
  }

  if (booking.status && booking.status !== "PENDING_DEPOSIT") {
    return (
      <main className="page"><div className="wrap" style={{ maxWidth: 560 }}>
        <div className="notice notice--warn" role="alert">
          <Icon name="alert" size={16} />Đơn #{booking.booking_id} không còn ở trạng thái chờ cọc.
        </div>
        <p><Link to="/courts" className="link">Về trang tìm sân</Link></p>
      </div></main>
    );
  }

  return (
    <DepositFlow
      key={id}
      bookingId={Number(id)}
      booking={booking}
      priceData={priceData}
      navigate={navigate}
      fetchUser={fetchUser}
    />
  );
}

// Tách ra để tránh hooks trong conditional render
function DepositFlow({ bookingId, booking, priceData, navigate, fetchUser }) {
  // ── Countdown giữ chỗ ──
  const [countdown, setCountdown] = useState(() => secondsUntil(booking.hold_expires_at));
  const timerRef = useRef(null);

  useEffect(() => {
    clearInterval(timerRef.current);
    timerRef.current = setInterval(() => {
      setCountdown(secondsUntil(booking.hold_expires_at));
    }, 1000);
    return () => clearInterval(timerRef.current);
  }, [booking.hold_expires_at]);

  // ── Thanh toán cọc ──
  const [depositStatus, setDepositStatus] = useState("idle"); // idle | loading | success | error
  const [depositResult, setDepositResult] = useState(null);
  const [depositError, setDepositError] = useState("");

  const handleDeposit = useCallback(async () => {
    setDepositStatus("loading");
    setDepositError("");
    try {
      const res = await depositBooking(bookingId);
      setDepositResult(res.data);
      setDepositStatus("success");
      // Cập nhật số dư ví trên navbar
      await fetchUser();
    } catch (err) {
      setDepositError(err.message || "Thanh toán cọc thất bại. Vui lòng thử lại.");
      setDepositStatus("error");
    }
  }, [bookingId, fetchUser]);

  const isExpired = countdown === 0;

  // ── Render: đặt cọc thành công ──
  if (depositStatus === "success" && depositResult) {
    return (
      <main className="page"><div className="wrap" style={{ maxWidth: 560 }}>
        <BookingSteps at={2} />
        <div className="success">
          <div className="success__icon" aria-hidden="true">
            <svg viewBox="0 0 52 52"><circle className="sc-ring" cx="26" cy="26" r="24" /><path className="sc-check" d="M15.5 27l7 7 14-15" /></svg>
          </div>
          <h2>Đặt cọc thành công!</h2>
          <p className="muted">Lịch đặt sân đã được xác nhận</p>

          <div className="card" style={{ marginTop: 24, textAlign: "left" }}>
            <dl className="kv">
              <dt>Mã đặt sân</dt><dd className="mono">#{depositResult.booking_id}</dd>
              <dt>Trạng thái</dt><dd><span className="badge badge--deposited">Đã đặt cọc</span></dd>
              <dt>Tiền cọc đã thanh toán</dt><dd className="num">{formatVnd(depositResult.deposit_amount_paid)}</dd>
              <dt>Còn thanh toán tại sân</dt><dd className="num">{formatVnd(depositResult.remaining_amount_due_at_court)}</dd>
              <dt>Số dư ví hiện tại</dt><dd className="num">{formatVnd(depositResult.wallet_balance_remaining)}</dd>
            </dl>
          </div>

          <div className="row" style={{ justifyContent: "center", marginTop: 20 }}>
            <button className="btn btn--primary" type="button" onClick={() => navigate("/")}>
              Về trang chủ
            </button>
            <button className="btn" type="button" onClick={() => navigate("/courts")}>
              Tìm sân khác
            </button>
          </div>
        </div>
      </div></main>
    );
  }

  // ── Render: form đặt cọc ──
  const depositAmount = booking.deposit_amount_required;
  const totalAmount   = booking.total_amount;
  const remaining     = totalAmount - depositAmount;
  const facilityName  = priceData?.facility_name ?? booking.facility_name;

  return (
    <main className="page"><div className="wrap" style={{ maxWidth: 560 }}>
      <div className="crumbs">
        <button className="link" type="button" onClick={() => navigate(-1)}>← Quay lại</button>
      </div>
      <BookingSteps at={1} />

      <div className="card">
        <h2>Thanh toán tiền cọc</h2>

        {/* Thông tin đơn */}
        <dl className="kv" style={{ marginTop: 16 }}>
          <dt>Mã đặt sân</dt><dd className="mono">#{booking.booking_id}</dd>
          <dt>Sân</dt><dd>{booking.court_name ?? priceData?.court_name}</dd>
          {facilityName && <><dt>Cơ sở</dt><dd>{facilityName}</dd></>}
          <dt>Ngày chơi</dt><dd>{booking.play_date}</dd>
        </dl>
        <hr className="divider" />

        {/* Bảng kê tiền */}
        <div className="bill-row">
          <span>Tổng tiền</span>
          <span className="num">{formatVnd(totalAmount)}</span>
        </div>
        <div className="bill-row">
          <span>Còn lại thanh toán tại sân</span>
          <span className="num">{formatVnd(remaining)}</span>
        </div>
        <div className="deposit-box">
          <span>Tiền cọc cần thanh toán (30%)</span>
          <b>{formatVnd(depositAmount)}</b>
        </div>

        {/* Countdown */}
        <div className={"timer" + (isExpired || countdown <= 60 ? " urgent" : "")} style={{ margin: "16px 0" }}>
          <i />
          {isExpired ? "Đã hết thời gian giữ chỗ" : `Hết hạn sau ${formatCountdown(countdown)}`}
        </div>

        {/* Thông báo lỗi */}
        {isExpired && (
          <div className="notice notice--danger" role="alert">
            <Icon name="alert" size={16} />Thời gian giữ chỗ đã hết. Vui lòng quay lại chọn sân và đặt lại.
          </div>
        )}
        {depositStatus === "error" && depositError && (
          <div className="notice notice--danger" role="alert">
            <Icon name="alert" size={16} />{depositError}
          </div>
        )}

        {/* Nút đặt cọc — khóa khi đang xử lý hoặc đã hết hạn */}
        {!isExpired && (
          <button
            className="btn btn--primary btn--block btn--lg"
            style={{ marginTop: 16 }}
            type="button"
            onClick={handleDeposit}
            disabled={depositStatus === "loading"}
          >
            {depositStatus === "loading"
              ? "Đang xử lý..."
              : `Xác nhận đặt cọc ${formatVnd(depositAmount)}`}
          </button>
        )}

        {isExpired && (
          <button
            className="btn btn--block"
            type="button"
            onClick={() => navigate("/courts")}
            style={{ marginTop: 16 }}
          >
            Chọn lại sân
          </button>
        )}
      </div>
    </div></main>
  );
}
