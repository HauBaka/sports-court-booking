import { useEffect, useRef, useState } from "react";
import { useOutletContext } from "react-router-dom";
import { Icon, Modal, StatusBadge } from "../../components/ui";
import { listBookings, completeBooking } from "../../services/bookingService";
import { listMyFacilities } from "../../services/facilityService";
import { formatVnd } from "../../utils/format";
import "../../styles/owner-bookings.css";

// ─── Constants ────────────────────────────────────────────────────────────────

const WD = ["CN", "T2", "T3", "T4", "T5", "T6", "T7"];

const STATUS_FILTERS = [
  { key: "ALL",             label: "Tất cả" },
  { key: "PENDING_DEPOSIT", label: "Chờ đặt cọc" },
  { key: "DEPOSITED",       label: "Đã đặt cọc" },
  { key: "COMPLETED",       label: "Đã hoàn tất" },
  { key: "CANCELLED",       label: "Đã hủy" },
];

// ─── Helpers ──────────────────────────────────────────────────────────────────

/** "YYYY-MM-DD" → Date object (giờ local, không UTC-shift) */
function parseLocalDate(iso) {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, m - 1, d);
}

/** Date → "YYYY-MM-DD" */
function toDateKey(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

/** "YYYY-MM-DD" → "T3, 10/11/2026" */
function formatDateLong(iso) {
  const d = parseLocalDate(iso);
  const wd = WD[d.getDay()];
  const dd = String(d.getDate()).padStart(2, "0");
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  return `${wd}, ${dd}/${mm}/${d.getFullYear()}`;
}

/** UTC ISO → "HH:MM" giờ Việt Nam (UTC+7) */
function utcToVnTime(isoUtc) {
  if (!isoUtc) return "";
  const d = new Date(isoUtc);
  const vn = new Date(d.getTime() + 7 * 60 * 60 * 1000);
  const h = String(vn.getUTCHours()).padStart(2, "0");
  const mn = String(vn.getUTCMinutes()).padStart(2, "0");
  return `${h}:${mn}`;
}

/** start_at + end_at → "HH:MM–HH:MM" */
function timeRange(startAt, endAt) {
  const s = utcToVnTime(startAt);
  const e = utcToVnTime(endAt);
  if (!s) return "";
  return e ? `${s}–${e}` : s;
}

/** Kiểm tra đã đến giờ chơi chưa (start_at là UTC ISO string).
 *  Dùng giờ máy khách — có thể lệch với now_vn() phía BE nếu đồng hồ client sai.
 *  Chỉ ảnh hưởng UI (hiện/ẩn nút); BE vẫn chặn độc lập bằng CANNOT_SETTLE_BEFORE_START.
 */
function playStarted(startAt) {
  if (!startAt) return false;
  return new Date(startAt) <= new Date();
}

// ─── Skeleton ─────────────────────────────────────────────────────────────────

function SkeletonRow() {
  return (
    <tr className="obk-skel" aria-hidden="true">
      {[48, 72, 90, 80, 110, 70, 90, 80].map((w, i) => (
        <td key={i}><span className="obk-skel__box" style={{ width: w }} /></td>
      ))}
    </tr>
  );
}

// ─── Chip lọc trạng thái ──────────────────────────────────────────────────────

function FilterChips({ value, counts, onChange }) {
  return (
    <div className="obk-chips" role="group" aria-label="Lọc theo trạng thái">
      {STATUS_FILTERS.map(({ key, label }) => {
        const count = key === "ALL" ? null : (counts[key] ?? null);
        return (
          <button
            key={key}
            className={"obk-chip" + (value === key ? " on" : "")}
            onClick={() => onChange(key)}
            aria-pressed={value === key}
          >
            {label}
            {count != null && count > 0 && (
              <span className="obk-chip__count">{count}</span>
            )}
          </button>
        );
      })}
    </div>
  );
}

// ─── Modal chi tiết đơn ───────────────────────────────────────────────────────

function BookingDetailModal({ booking, onClose, onComplete }) {
  const [completing, setCompleting] = useState(false);
  const [doneMsg,    setDoneMsg]    = useState("");

  if (!booking) return null;
  const range    = timeRange(booking.start_at, booking.end_at);
  const canStart = playStarted(booking.start_at);
  const showBtn  = booking.status === "DEPOSITED";

  const handleComplete = async () => {
    setCompleting(true);
    setDoneMsg("");
    try {
      const res = await completeBooking(booking.id);
      const amount = res.data?.settled_deposit_amount ?? booking.deposit_amount;
      setDoneMsg(`Đã nhận ${formatVnd(amount)} vào ví`);
      onComplete(booking.id, amount);
    } catch (err) {
      setDoneMsg(err.message || "Không thể xác nhận hoàn tất.");
    } finally {
      setCompleting(false);
    }
  };

  return (
    <Modal
      title={`Đơn #${booking.id}`}
      onClose={onClose}
      footer={
        <>
          <button className="btn btn--ghost" onClick={onClose}>Đóng</button>
          {showBtn && (
            <button
              className="btn btn--primary"
              disabled={!canStart || completing}
              onClick={handleComplete}
              title={!canStart ? "Xác nhận được khi đến giờ chơi" : undefined}
            >
              {completing ? "Đang xử lý…" : "Xác nhận hoàn tất"}
            </button>
          )}
        </>
      }
    >
      <div className="obk-modal__badge">
        <StatusBadge status={booking.status} />
      </div>
      <dl className="obk-kv">
        <dt>Khách hàng</dt>
        <dd>{booking.customer_name || "—"}</dd>

        <dt>Số điện thoại</dt>
        <dd>
          {booking.customer_phone ? (
            <a href={`tel:${booking.customer_phone}`} className="obk-phone">
              {booking.customer_phone}
            </a>
          ) : "—"}
        </dd>

        <dt>Cơ sở</dt>
        <dd>{booking.facility_name}</dd>

        <dt>Sân</dt>
        <dd>{booking.court_name}</dd>

        <dt>Ngày chơi</dt>
        <dd>{formatDateLong(booking.play_date)}</dd>

        <dt>Giờ chơi</dt>
        <dd className="mono">{range || "—"}</dd>

        <dt>Tổng tiền</dt>
        <dd className="mono">{formatVnd(booking.total_amount)}</dd>

        <dt>Tiền cọc</dt>
        <dd className="mono">{formatVnd(booking.deposit_amount)}</dd>

        <dt>Thu tại sân</dt>
        <dd className="mono">{formatVnd(booking.total_amount - booking.deposit_amount)}</dd>
      </dl>

      {showBtn && !canStart && (
        <p className="small muted obk-modal__hint">Xác nhận được khi đến giờ chơi.</p>
      )}
      {doneMsg && (
        <p className={`small obk-modal__done${doneMsg.startsWith("Đã") ? " obk-modal__done--ok" : " obk-modal__done--err"}`}>
          {doneMsg}
        </p>
      )}
    </Modal>
  );
}

// ─── Hàng bảng ────────────────────────────────────────────────────────────────

function BookingRow({ booking, onOpen }) {
  const isCancelled = booking.status === "CANCELLED";
  const isCompleted = booking.status === "COMPLETED";
  const range       = timeRange(booking.start_at, booking.end_at);
  const showDone    = booking.status === "DEPOSITED" && playStarted(booking.start_at);

  return (
    <tr
      className={"obk-row" + (isCancelled ? " obk-row--cancelled" : "") + (isCompleted ? " obk-row--completed" : "")}
      onClick={() => onOpen(booking)}
      tabIndex={0}
      onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && e.target === e.currentTarget && onOpen(booking)}
      role="button"
      aria-label={`Xem đơn #${booking.id}`}
    >
      <td className="mono obk-cell--id">#{booking.id}</td>
      <td className="mono obk-cell--time">{range || "—"}</td>
      <td>{booking.court_name}</td>
      <td>
        <div className="obk-customer">
          <span>{booking.customer_name || "—"}</span>
          {booking.customer_phone && (
            <span className="small muted obk-phone-inline">{booking.customer_phone}</span>
          )}
        </div>
      </td>
      <td className="mono obk-cell--price">{formatVnd(booking.total_amount)}</td>
      <td className="mono obk-cell--deposit muted">{formatVnd(booking.deposit_amount)}</td>
      <td>
        <StatusBadge status={booking.status} />
      </td>
      <td className="obk-cell--action">
        {showDone && (
          <button
            className="btn btn--sm btn--primary obk-done-btn"
            onClick={(e) => { e.stopPropagation(); onOpen(booking); }}
            title="Mở chi tiết để xác nhận hoàn tất"
          >
            <Icon name="check" size={13} />
            Hoàn tất
          </button>
        )}
      </td>
    </tr>
  );
}

// ─── Bảng theo sân ────────────────────────────────────────────────────────────

function CourtGroup({ courtName, bookings, onOpen, onComplete }) {
  return (
    <section className="obk-group">
      <h3 className="obk-group__name">
        <Icon name="list" size={15} />
        {courtName}
        <span className="obk-group__count muted">{bookings.length} đơn</span>
      </h3>
      <div className="obk-table-wrap">
        <table className="obk-table">
          <thead>
            <tr>
              <th>Mã đơn</th>
              <th>Giờ chơi</th>
              <th>Sân</th>
              <th>Khách hàng</th>
              <th>Tổng tiền</th>
              <th>Tiền cọc</th>
              <th>Trạng thái</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {bookings.map((b) => (
              <BookingRow key={b.id} booking={b} onOpen={onOpen} />
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

export default function OwnerBookingsPage() {
  const { user } = useOutletContext();

  /* Danh sách cơ sở */
  const [facilities,     setFacilities]     = useState([]);
  const [facilityStatus, setFacilityStatus] = useState("loading"); // "loading"|"ready"|"error"
  const [facilityReload, setFacilityReload] = useState(0);

  /* Bộ lọc */
  const [facilityId, setFacilityId] = useState(null);
  const [date,       setDate]       = useState(() => toDateKey(new Date()));
  const [filter,     setFilter]     = useState("ALL");

  /* Dữ liệu đơn */
  const [bookings,  setBookings]  = useState([]);
  const [pageState, setPageState] = useState("loading"); // "loading"|"ready"|"error"
  const [errorMsg,  setErrorMsg]  = useState("");
  const [reload,    setReload]    = useState(0);

  /* Modal chi tiết */
  const [selected, setSelected] = useState(null);

  const [truncated, setTruncated] = useState(false);
  const [toast, setToast] = useState("");
  const toastTimer = useRef(null);

  const showToast = (msg) => {
    setToast(msg);
    clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(""), 4000);
  };

  useEffect(() => () => clearTimeout(toastTimer.current), []);

  /* Callback khi complete thành công hoặc thất bại — cập nhật state tại chỗ */
  const handleComplete = (bookingId, settledAmount, errorMsg) => {
    if (errorMsg) {
      showToast(`✕ ${errorMsg}`);
      return;
    }
    setBookings((prev) =>
      prev.map((b) => b.id === bookingId ? { ...b, status: "COMPLETED" } : b)
    );
    setSelected((prev) =>
      prev?.id === bookingId ? { ...prev, status: "COMPLETED" } : prev
    );
    showToast(`✓ Đã nhận ${formatVnd(settledAmount)} vào ví`);
  };

  /* Ref để không setState sau unmount */
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  // Tải danh sách cơ sở của owner
  useEffect(() => {
    if (!user?.id) return;
    setFacilityStatus("loading");
    listMyFacilities(user.id)
      .then((list) => {
        if (!mounted.current) return;
        setFacilities(list);
        if (list.length > 0) setFacilityId(list[0].id);
        setFacilityStatus("ready");
      })
      .catch(() => {
        if (!mounted.current) return;
        setFacilityStatus("error");
      });
  }, [user?.id, facilityReload]);

  // Tải đơn đặt sân khi thay đổi cơ sở hoặc ngày (không reload trang)
  useEffect(() => {
    if (!facilityId || !date) return;

    let cancelled = false;
    setPageState("loading");
    setBookings([]);
    setTruncated(false);
    setErrorMsg("");

    listBookings({
      facility_id: facilityId,
      from_date: date,
      to_date: date,
      limit: 100,
    })
      .then((res) => {
        if (cancelled) return;
        const data = res.data ?? [];
        setBookings(data);
        setTruncated(data.length === 100);
        setPageState("ready");
      })
      .catch((err) => {
        if (cancelled) return;
        setErrorMsg(err.message || "Không tải được danh sách đặt sân.");
        setPageState("error");
      });

    return () => { cancelled = true; };
  }, [facilityId, date, reload]);

  // ── Tính counts cho filter chips ──────────────────────────────────────────
  const counts = bookings.reduce((acc, b) => {
    acc[b.status] = (acc[b.status] || 0) + 1;
    return acc;
  }, {});

  // ── Lọc + group theo sân ──────────────────────────────────────────────────
  const filtered = bookings.filter((b) =>
    filter === "ALL" ? true : b.status === filter
  );

  // Group theo court_id, sort theo start_at bên trong mỗi nhóm
  const groups = filtered.reduce((acc, b) => {
    if (!acc[b.court_id]) acc[b.court_id] = { courtId: b.court_id, courtName: b.court_name, bookings: [] };
    acc[b.court_id].bookings.push(b);
    return acc;
  }, {});
  Object.values(groups).forEach((g) => {
    g.bookings.sort((a, b) => (a.start_at < b.start_at ? -1 : 1));
  });
  const groupList = Object.values(groups).sort((a, b) =>
    a.courtName.localeCompare(b.courtName, "vi")
  );

  // ── Thống kê tóm tắt ngày ─────────────────────────────────────────────────
  const activeBks    = bookings.filter((b) => b.status !== "CANCELLED");
  const depositedBks = bookings.filter((b) => b.status === "DEPOSITED" || b.status === "COMPLETED");
  const totalRevenue  = activeBks.reduce((s, b) => s + b.total_amount, 0);
  const totalDeposit  = depositedBks.reduce((s, b) => s + b.deposit_amount, 0);
  const totalAtCourt  = depositedBks.reduce((s, b) => s + (b.total_amount - b.deposit_amount), 0);

  // ── Điều hướng ngày ───────────────────────────────────────────────────────
  const shiftDate = (n) => {
    const d = parseLocalDate(date);
    d.setDate(d.getDate() + n);
    setDate(toDateKey(d));
  };

  const goToday = () => setDate(toDateKey(new Date()));
  const isToday = date === toDateKey(new Date());

  // ── Facility picker ───────────────────────────────────────────────────────
  const handleFacilityChange = (e) => {
    setFacilityId(Number(e.target.value));
  };

  return (
    <>
      {/* ── Page header ───────────────────────────────────────────────────── */}
      <div className="page-head">
        <div>
          <h1>Lịch đặt theo ngày</h1>
        </div>
        <div className="row obk-controls">
          {/* Chọn cơ sở */}
          {facilityStatus === "ready" && facilities.length > 0 && (
            <select
              className="select obk-facility-select"
              value={facilityId ?? ""}
              onChange={handleFacilityChange}
              aria-label="Chọn cơ sở"
            >
              {facilities.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.name}
                </option>
              ))}
            </select>
          )}

          {/* Điều hướng ngày */}
          <span className="seg obk-day-nav">
            <button
              onClick={() => shiftDate(-1)}
              aria-label="Ngày trước"
              title="Ngày trước"
            >
              <Icon name="chevL" size={16} />
            </button>
            <button
              className={"obk-day-label" + (isToday ? " on" : "")}
              onClick={goToday}
              title="Về hôm nay"
              aria-label={isToday ? "Hôm nay" : `${formatDateLong(date)} — click để về hôm nay`}
            >
              {formatDateLong(date)}
            </button>
            <button
              onClick={() => shiftDate(1)}
              aria-label="Ngày sau"
              title="Ngày sau"
            >
              <Icon name="chevR" size={16} />
            </button>
          </span>


        </div>
      </div>

      {/* ── Tóm tắt ngày ─────────────────────────────────────────────────── */}
      {pageState === "ready" && bookings.length > 0 && (
        <div className="obk-summary">
          {[
            ["Tổng đơn (chưa hủy)",  activeBks.length,        false],
            ["Tiền sân (chưa hủy)",  formatVnd(totalRevenue),  true],
            ["Cọc đã giữ (đã cọc)",  formatVnd(totalDeposit),  true],
            ["Thu tại sân (đã cọc)", formatVnd(totalAtCourt),  true],
          ].map(([label, value]) => (
            <div key={label} className="obk-summary__item">
              <span className="small muted">{label}</span>
              <b className="mono">{value}</b>
            </div>
          ))}
        </div>
      )}

      {/* ── Filter chips ──────────────────────────────────────────────────── */}
      <FilterChips value={filter} counts={counts} onChange={(k) => setFilter(k)} />

      {/* ── Trạng thái loading facility ───────────────────────────────────── */}
      {facilityStatus === "loading" && (
        <div className="obk-loading">
          <span className="obk-spinner" aria-label="Đang tải..." />
        </div>
      )}
      {facilityStatus === "error" && (
        <div className="notice notice--danger" role="alert">
          Không tải được danh sách cơ sở. <button className="btn btn--ghost btn--sm" onClick={() => setFacilityReload((k) => k + 1)}>Thử lại</button>
        </div>
      )}
      {facilityStatus === "ready" && facilities.length === 0 && (
        <div className="empty">
          <p>Bạn chưa có cơ sở nào. Hãy tạo cơ sở trước.</p>
        </div>
      )}

      {/* ── Nội dung chính ────────────────────────────────────────────────── */}
      {facilityStatus === "ready" && facilities.length > 0 && (
        <>
          {/* Loading đơn */}
          {pageState === "loading" && (
            <div className="card card--flush obk-table-wrap">
              <table className="obk-table">
                <thead>
                  <tr>
                    <th>Mã đơn</th><th>Giờ chơi</th><th>Sân</th>
                    <th>Khách hàng</th><th>Tổng tiền</th><th>Tiền cọc</th><th>Trạng thái</th>
                  </tr>
                </thead>
                <tbody>
                  {[0, 1, 2, 3].map((i) => <SkeletonRow key={i} />)}
                </tbody>
              </table>
            </div>
          )}

          {/* Error */}
          {pageState === "error" && (
            <div className="notice notice--danger" role="alert">
              {errorMsg}
              <button
                className="btn btn--ghost btn--sm"
                style={{ marginLeft: 12 }}
                onClick={() => setReload((k) => k + 1)}
              >
                <Icon name="refresh" size={14} /> Thử lại
              </button>
            </div>
          )}

          {/* Empty */}
          {pageState === "ready" && filtered.length === 0 && (
            <div className="empty obk-empty">
              <div className="obk-empty__icon" aria-hidden="true">
                <svg width="64" height="40" viewBox="0 0 200 120" fill="none" stroke="currentColor" strokeWidth="1.2">
                  <rect x="10" y="10" width="180" height="100" rx="3" />
                  <path d="M100 10v100M10 22h180M10 98h180M66 22v76M134 22v76M10 60h56M134 60h56" />
                </svg>
              </div>
              <p>
                {filter === "ALL"
                  ? `Không có đơn đặt sân nào vào ${formatDateLong(date)}.`
                  : `Không có đơn nào ở trạng thái "${STATUS_FILTERS.find((f) => f.key === filter)?.label}".`}
              </p>
            </div>
          )}

          {/* Cảnh báo khi kết quả bị cắt tại 100 đơn */}
          {pageState === "ready" && truncated && (
            <div className="notice notice--danger" role="alert" style={{ marginBottom: 16 }}>
              <Icon name="alert" size={15} />
              {" "}Ngày này có hơn 100 đơn — danh sách chỉ hiển thị 100 đơn đầu. Thống kê có thể chưa đầy đủ.
            </div>
          )}

          {/* Danh sách group theo sân */}
          {pageState === "ready" && groupList.length > 0 && (
            <div className="obk-groups">
              {groupList.map((g) => (
                <CourtGroup
                  key={g.courtId}
                  courtName={g.courtName}
                  bookings={g.bookings}
                  onOpen={setSelected}
                />
              ))}
            </div>
          )}
        </>
      )}

      {/* ── Modal chi tiết ────────────────────────────────────────────────── */}
      {selected && (
        <BookingDetailModal
          booking={selected}
          onClose={() => setSelected(null)}
          onComplete={handleComplete}
        />
      )}

      {/* ── Toast ─────────────────────────────────────────────────────────── */}
      {toast && (
        <div
          className={"obk-toast" + (toast.startsWith("✕") ? " obk-toast--err" : "")}
          role="status"
          aria-live="polite"
        >
          {toast}
        </div>
      )}
    </>
  );
}
