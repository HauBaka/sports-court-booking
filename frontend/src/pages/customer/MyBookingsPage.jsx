import { useEffect, useState, useCallback } from "react";
import { Link } from "react-router-dom";
import Icon from "../../components/ui/Icon";
import StatusBadge from "../../components/ui/StatusBadge";
import { formatVnd } from "../../utils/format";
import { listBookings } from "../../services/bookingService";
import { useUser } from "../../context/UserContext";
import { useRole } from "../../context/RoleContext";
import "../../styles/my-bookings.css";

// ─── Constants ────────────────────────────────────────────────
const TABS = [
  { key: "ALL",             label: "Tất cả" },
  { key: "PENDING_DEPOSIT", label: "Chờ đặt cọc" },
  { key: "DEPOSITED",       label: "Đã đặt cọc" },
  { key: "COMPLETED",       label: "Đã hoàn tất" },
  { key: "CANCELLED",       label: "Đã hủy" },
];

const WD     = ["CN", "T2", "T3", "T4", "T5", "T6", "T7"];
const PAGE_SIZE = 8;
const OWNER_FETCH_LIMIT = 100; // limit tối đa của 3.5

/**
 * Owner: 3.5 trả cả đơn của khách tại cơ sở của owner, nên tải hết các trang
 * rồi chỉ giữ đơn do chính owner đặt (user_id = người đăng nhập).
 */
async function fetchOwnBookings(userId) {
  const mine = [];
  for (let p = 1; ; p++) {
    const res = await listBookings({ page: p, limit: OWNER_FETCH_LIMIT });
    mine.push(...(res.data ?? []).filter((b) => b.user_id === userId));
    if (p >= (res.meta?.total_pages ?? 1)) break;
  }
  return mine;
}

/** Owner: dựng tab, phân trang, thống kê và UpNext từ danh sách đơn đã lọc. */
function buildOwnerView(list, tab, page) {
  const byStatus = { PENDING_DEPOSIT: 0, DEPOSITED: 0, COMPLETED: 0, CANCELLED: 0 };
  let totalDeposited = 0;
  for (const b of list) {
    if (b.status in byStatus) byStatus[b.status] += 1;
    if (b.status === "DEPOSITED") totalDeposited += b.deposit_amount ?? 0;
  }
  const filtered = tab === "ALL" ? list : list.filter((b) => b.status === tab);
  return {
    bookings: filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE),
    totalPages: Math.max(1, Math.ceil(filtered.length / PAGE_SIZE)),
    stats: { byStatus, totalDeposited },
    upcoming: list.filter((b) => b.status === "PENDING_DEPOSIT" || b.status === "DEPOSITED"),
  };
}

// ─── Helpers ─────────────────────────────────────────────────

/** Parse "YYYY-MM-DD" → Date object (giờ Việt Nam, không UTC-shift) */
function parseDate(iso) {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, m - 1, d);
}

function formatDate(iso) {
  const d = parseDate(iso);
  return { day: d.getDate(), wd: WD[d.getDay()], month: d.getMonth() + 1 };
}

/**
 * Lấy giờ bắt đầu từ start_at (UTC ISO string) → "HH:MM" theo UTC+7
 * API trả "2026-11-10T09:00:00Z" = 16:00 giờ VN
 */
function utcToVnTime(isoUtc) {
  if (!isoUtc) return "";
  const d = new Date(isoUtc);
  // UTC+7: cộng thêm 7*60 phút
  const vn = new Date(d.getTime() + 7 * 60 * 60 * 1000);
  const h = String(vn.getUTCHours()).padStart(2, "0");
  const m = String(vn.getUTCMinutes()).padStart(2, "0");
  return `${h}:${m}`;
}

/**
 * Tạo chuỗi "HH:MM–HH:MM" từ start_at và end_at (UTC)
 * Dùng để hiển thị trên thẻ booking
 */
function timeRange(startAt, endAt) {
  return `${utcToVnTime(startAt)}–${utcToVnTime(endAt)}`;
}

/**
 * "còn X ngày Y giờ" từ bây giờ tới start_at (UTC ISO string)
 */
function countdownText(startAt) {
  if (!startAt) return "";
  const diff = new Date(startAt) - Date.now();
  if (diff <= 0) return "";
  const totalMin = Math.round(diff / 60000);
  const d = Math.floor(totalMin / 1440);
  const h = Math.floor((totalMin % 1440) / 60);
  if (d > 0) return `còn ${d} ngày${h > 0 ? ` ${h} giờ` : ""}`;
  if (h > 0) return `còn ${h} giờ ${totalMin % 60} phút`;
  return `còn ${totalMin} phút`;
}

// ─── Thẻ skeleton ─────────────────────────────────────────────
function SkeletonCard() {
  return (
    <div className="bkc bkc--skel" aria-hidden="true">
      <div className="bkc-skel-box" style={{ width: 84, height: 88, borderRadius: 14, flexShrink: 0 }} />
      <div style={{ flex: 1, display: "flex", flexDirection: "column", gap: 10 }}>
        <div className="bkc-skel-box" style={{ width: "60%", height: 16 }} />
        <div className="bkc-skel-box" style={{ width: "80%", height: 12 }} />
        <div className="bkc-skel-box" style={{ width: "45%", height: 12 }} />
      </div>
    </div>
  );
}

// ─── Thẻ booking ─────────────────────────────────────────────
function BookingCard({ booking }) {
  const { day, wd, month } = formatDate(booking.play_date);
  const range = timeRange(booking.start_at, booking.end_at);
  const isCancelled = booking.status === "CANCELLED";

  return (
    <Link
      to={`/bookings/${booking.id}`}
      className={`bkc${isCancelled ? " bkc--off" : ""}`}
    >
      {/* Ô ngày */}
      <span className="bkc__date">
        <b>{day}</b>
        <span>{wd} · Th{month}</span>
      </span>

      {/* Nội dung */}
      <span className="bkc__main">
        <span className="bkc__top">
          <span className="bkc__name">{booking.facility_name}</span>
          <StatusBadge status={booking.status} />
        </span>
        <span className="bkc__sub small ink2">
          {booking.court_name}
          {range && <> · <span className="mono">{range}</span></>}
        </span>
        <span className="bkc__foot">
          <span className="bkc__id small muted">
            <span className="mono">#{booking.id}</span>
          </span>
          <span>
            <span className="bkc__price mono">{formatVnd(booking.total_amount)}</span>
            <span className="bkc__deposit muted"> cọc <span className="mono">{formatVnd(booking.deposit_amount)}</span></span>
          </span>
        </span>
      </span>
    </Link>
  );
}

// ─── Sidebar: buổi sắp tới ───────────────────────────────────
function UpNext({ bookings }) {
  // Lấy buổi sắp nhất có status DEPOSITED hoặc PENDING_DEPOSIT, start_at > now
  const next = bookings
    .filter((b) => ["DEPOSITED", "PENDING_DEPOSIT"].includes(b.status))
    .filter((b) => b.start_at && new Date(b.start_at) > new Date())
    .sort((a, b) => new Date(a.start_at) - new Date(b.start_at))[0];

  if (!next) {
    return (
      <section className="upnext--none" aria-label="Buổi sắp tới">
        <svg width="88" height="53" viewBox="0 0 200 120" fill="none" stroke="currentColor" strokeWidth="1.2" aria-hidden="true" style={{ color: "var(--muted)", opacity: 0.4 }}>
          <rect x="10" y="10" width="180" height="100" rx="3" />
          <path d="M100 10v100M10 22h180M10 98h180M66 22v76M134 22v76M10 60h56M134 60h56" />
        </svg>
        <h3>Chưa có buổi sắp tới</h3>
        <Link className="btn btn--sm btn--primary" to="/courts">Tìm sân trống</Link>
      </section>
    );
  }

  const { day, wd, month } = formatDate(next.play_date);
  const range = timeRange(next.start_at, next.end_at);
  const countdown = countdownText(next.start_at);
  const needDeposit = next.status === "PENDING_DEPOSIT";
  const remaining = next.total_amount - next.deposit_amount;

  return (
    <section className="upnext card--flush" aria-label="Buổi sắp tới">
      <div className="upnext__body">
        <span className="small muted">Buổi sắp tới</span>
        {countdown && (
          <span className="upnext__count" style={{ width: "fit-content" }}>
            <Icon name="clock" size={13} />
            {countdown}
          </span>
        )}
        <h3>{next.facility_name}</h3>
        <div className="ink2 small">
          {wd} {day}/{month}
          {range && <> · <span className="mono">{range}</span></>}
          {" · "}{next.court_name}
        </div>
        <div className="upnext-bill-row">
          <span>{needDeposit ? "Cần đặt cọc" : "Còn trả tại sân"}</span>
          <span className="upnext-num mono">
            {formatVnd(needDeposit ? next.deposit_amount : remaining)}
          </span>
        </div>
        <div className="upnext-actions">
          <Link
            className={`btn btn--sm${needDeposit ? " btn--primary" : ""}`}
            to={`/bookings/${next.id}`}
          >
            {needDeposit ? "Đặt cọc ngay" : "Xem đơn"}
          </Link>
        </div>
      </div>
    </section>
  );
}

// ─── Sidebar: thống kê nhanh ─────────────────────────────────
function QuickStats({ allBookingsMeta }) {
  // allBookingsMeta: { total, byStatus: { PENDING_DEPOSIT, DEPOSITED, COMPLETED, CANCELLED } }
  if (!allBookingsMeta) {
    return (
      <div className="mybk__stats card" aria-label="Thống kê nhanh">
        {["Buổi đã đặt", "Đang giữ chỗ", "Cọc đang giữ", "Đã hoàn tất"].map((label) => (
          <div key={label}>
            <span className="mybk__stat-label">{label}</span>
            <b className="muted">—</b>
          </div>
        ))}
      </div>
    );
  }

  const { byStatus, totalDeposited } = allBookingsMeta;
  const live = (byStatus.PENDING_DEPOSIT ?? 0) + (byStatus.DEPOSITED ?? 0) + (byStatus.COMPLETED ?? 0);

  const stats = [
    ["Buổi đã đặt",   String(live)],
    ["Đang giữ chỗ",  String(byStatus.PENDING_DEPOSIT ?? 0)],
    ["Cọc đang giữ",  formatVnd(totalDeposited ?? 0)],
    ["Đã hoàn tất",   String(byStatus.COMPLETED ?? 0)],
  ];

  return (
    <div className="mybk__stats card" aria-label="Thống kê nhanh">
      {stats.map(([label, value]) => (
        <div key={label}>
          <span className="mybk__stat-label">{label}</span>
          <b>{value}</b>
        </div>
      ))}
    </div>
  );
}

// ─── Trang chính ─────────────────────────────────────────────
export default function MyBookingsPage() {
  const { role } = useRole();
  const { user, loading: userLoading, fetchUser } = useUser();
  const isOwner = role === "owner";
  const userId = user?.id;
  const [ownBookings, setOwnBookings] = useState(null); // chỉ dùng khi isOwner

  const [tab, setTab]     = useState("ALL");
  const [page, setPage]   = useState(1);
  const [status, setStatus] = useState("loading"); // "loading" | "ready" | "error"
  const [bookings, setBookings] = useState([]);
  const [meta, setMeta]   = useState(null);
  const [errorMsg, setErrorMsg] = useState("");
  // Đã có user thì luôn là "ready", kể cả khi fetchUser chạy lại, để không tải lại danh sách
  const userState = userId != null ? "ready" : userLoading ? "loading" : "error";
  const isUserError = isOwner && userState === "error";

  // Thống kê toàn bộ — fetch 1 lần khi mount, không phụ thuộc tab/page
  const [allBookingsMeta, setAllBookingsMeta] = useState(null);
  // Danh sách đơn PENDING_DEPOSIT + DEPOSITED đầy đủ — dùng cho UpNext
  const [upcomingBookings, setUpcomingBookings] = useState([]);

  useEffect(() => {
    if (isOwner) return; // owner tự tính thống kê từ ownBookings
    // Fetch song song 4 status để lấy count chính xác + tổng deposit
    Promise.all([
      listBookings({ status: "PENDING_DEPOSIT", page: 1, limit: 100 }),
      listBookings({ status: "DEPOSITED",        page: 1, limit: 100 }),
      listBookings({ status: "COMPLETED",        page: 1, limit: 1   }),
      listBookings({ status: "CANCELLED",        page: 1, limit: 1   }),
    ]).then(([pending, deposited, completed, cancelled]) => {
      const totalDeposited = (deposited.data ?? [])
        .reduce((sum, b) => sum + (b.deposit_amount ?? 0), 0);
      setAllBookingsMeta({
        byStatus: {
          PENDING_DEPOSIT: pending.meta?.total  ?? 0,
          DEPOSITED:       deposited.meta?.total ?? 0,
          COMPLETED:       completed.meta?.total ?? 0,
          CANCELLED:       cancelled.meta?.total ?? 0,
        },
        totalDeposited,
      });
      // Gộp PENDING + DEPOSITED để UpNext tìm buổi gần nhất chính xác
      setUpcomingBookings([...(pending.data ?? []), ...(deposited.data ?? [])]);
    }).catch(() => {
      // Thống kê lỗi không ảnh hưởng danh sách chính
    });
  }, [isOwner]);

  const [reloadKey, setReloadKey] = useState(0);

  // Owner: tải một lần toàn bộ đơn của mình, tab và phân trang xử lý ở client
  useEffect(() => {
    if (!isOwner) return;
    if (userState === "loading") {
      setStatus("loading");
      return;
    }
    if (userState === "error") {
      setErrorMsg("Không tải được thông tin tài khoản. Vui lòng thử lại.");
      setStatus("error");
      return;
    }
    let cancelled = false;
    setStatus("loading");
    fetchOwnBookings(userId)
      .then((list) => {
        if (cancelled) return;
        setOwnBookings(list);
        setStatus("ready");
      })
      .catch((err) => {
        if (cancelled) return;
        setErrorMsg(err.message || "Không tải được danh sách đặt sân.");
        setStatus("error");
      });
    return () => { cancelled = true; };
  }, [isOwner, userId, userState, reloadKey]);

  const ownerView = isOwner && ownBookings ? buildOwnerView(ownBookings, tab, page) : null;
  const shownBookings = ownerView ? ownerView.bookings : bookings;
  const statsMeta     = ownerView ? ownerView.stats : allBookingsMeta;
  const upcoming      = ownerView ? ownerView.upcoming : upcomingBookings;

  // Đếm số đơn theo từng tab từ statsMeta (fetch riêng, chính xác toàn bộ)
  const countFor = useCallback((key) => {
    if (!statsMeta) return null;
    const { byStatus } = statsMeta;
    if (key === "ALL")
      return (byStatus.PENDING_DEPOSIT ?? 0)
           + (byStatus.DEPOSITED       ?? 0)
           + (byStatus.COMPLETED       ?? 0)
           + (byStatus.CANCELLED       ?? 0);
    return byStatus[key] ?? 0;
  }, [statsMeta]);

  useEffect(() => {
    if (isOwner) return;
    let cancelled = false;
    setStatus("loading");
    const params = { page, limit: PAGE_SIZE };
    if (tab !== "ALL") params.status = tab;
    listBookings(params)
      .then((res) => {
        if (cancelled) return;
        setBookings(res.data ?? []);
        setMeta(res.meta ?? null);
        setStatus("ready");
      })
      .catch((err) => {
        if (cancelled) return;
        setErrorMsg(err.message || "Không tải được danh sách đặt sân.");
        setStatus("error");
      });
    return () => { cancelled = true; };
  }, [isOwner, tab, page, reloadKey]);

  const handleTabChange = (key) => {
    setTab(key);
    setPage(1);
  };

  const totalPages = ownerView ? ownerView.totalPages : (meta?.total_pages ?? 1);

  return (
    <main className="page">
      <div className="wrap">
        {/* Page head */}
        <div className="mybk-page-head">
          <h1>Lịch đặt của tôi</h1>
          <Link className="btn btn--primary btn--sm" to="/courts">
            <Icon name="plus" size={15} />
            Đặt sân mới
          </Link>
        </div>

        <div className="mybk">
          {/* ── Cột chính ── */}
          <div className="mybk__main">

            {/* Thanh tab */}
            <div className="mybk-seg" role="tablist" aria-label="Lọc theo trạng thái">
              {TABS.map(({ key, label }) => (
                <button
                  key={key}
                  role="tab"
                  aria-selected={tab === key}
                  className={tab === key ? "on" : ""}
                  onClick={() => handleTabChange(key)}
                >
                  {label}
                  {statsMeta && (
                    <span className="mybk-count">{countFor(key)}</span>
                  )}
                </button>
              ))}
            </div>

            {/* Loading */}
            {status === "loading" && (
              <div className="bkc-grid" aria-busy="true">
                {[0, 1, 2, 3].map((i) => <SkeletonCard key={i} />)}
              </div>
            )}

            {/* Error */}
            {status === "error" && (
              <div className="mybk-empty">
                <p style={{ color: "var(--danger)", marginBottom: 12 }} role="alert">{errorMsg}</p>
                <button
                  className="btn btn--sm"
                  type="button"
                  onClick={() => isUserError ? fetchUser() : setReloadKey((k) => k + 1)}
                >
                  Thử lại
                </button>
              </div>
            )}

            {/* Empty */}
            {status === "ready" && shownBookings.length === 0 && (
              <div className="mybk-empty">
                <div className="mybk-empty__art">
                  <svg width="80" height="48" viewBox="0 0 200 120" fill="none" stroke="currentColor" strokeWidth="1.2" aria-hidden="true">
                    <rect x="10" y="10" width="180" height="100" rx="3" />
                    <path d="M100 10v100M10 22h180M10 98h180M66 22v76M134 22v76M10 60h56M134 60h56" />
                  </svg>
                </div>
                <h3>Không có đơn ở mục này</h3>
                <p>Thử chọn tab khác hoặc đặt sân mới.</p>
                <Link className="mybk-link" to="/courts">Tìm sân trống</Link>
              </div>
            )}

            {/* Danh sách */}
            {status === "ready" && shownBookings.length > 0 && (
              <>
                <div className="bkc-grid mybk-stagger" key={tab + page}>
                  {shownBookings.map((b) => (
                    <BookingCard key={b.id} booking={b} />
                  ))}
                </div>

                {/* Phân trang server-side */}
                {totalPages > 1 && (
                  <nav className="mybk-pager" aria-label="Phân trang">
                    <button
                      onClick={() => setPage((p) => p - 1)}
                      disabled={page <= 1}
                      aria-label="Trang trước"
                    >
                      <Icon name="chevL" size={15} />
                    </button>
                    {Array.from({ length: totalPages }, (_, i) => (
                      <button
                        key={i + 1}
                        className="mybk-pager__num"
                        aria-current={page === i + 1 ? "page" : undefined}
                        onClick={() => setPage(i + 1)}
                      >
                        {i + 1}
                      </button>
                    ))}
                    <button
                      onClick={() => setPage((p) => p + 1)}
                      disabled={page >= totalPages}
                      aria-label="Trang sau"
                    >
                      <Icon name="chevR" size={15} />
                    </button>
                  </nav>
                )}
              </>
            )}

          </div>

          {/* ── Sidebar ── */}
          <aside className="mybk__side">
            <UpNext bookings={upcoming} />
            <QuickStats allBookingsMeta={statsMeta} />
          </aside>
        </div>
      </div>
    </main>
  );
}
