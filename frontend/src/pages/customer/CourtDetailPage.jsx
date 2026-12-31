import { useState, useEffect, useMemo, useCallback, useRef } from "react";
import { useParams, Link, useNavigate, useLocation } from "react-router-dom";
import { MapContainer, TileLayer, Marker, Popup } from "react-leaflet";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { getFacility, getFacilityServices } from "../../services/facilityService";
import { getFacilityReviews } from "../../services/reviewService";
import { getCourtSlots } from "../../services/courtService";
import { calculatePrice } from "../../services/bookingService";
import { formatTime, formatVnd } from "../../utils/format";
import Icon from "../../components/ui/Icon";
import DayStrip from "../../components/DayStrip";
import SlotGrid, { SlotLegend } from "../../components/SlotGrid";
import PhotoGallery from "../../components/PhotoGallery";
import CourtPhotos from "../../components/CourtPhotos";

delete L.Icon.Default.prototype._getIconUrl;
L.Icon.Default.mergeOptions({
  iconUrl: "https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon.png",
  iconRetinaUrl: "https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon-2x.png",
  shadowUrl: "https://unpkg.com/leaflet@1.9.4/dist/images/marker-shadow.png",
});

// ─────────────────────────────────────────────────────────────────
//  Helpers
// ─────────────────────────────────────────────────────────────────
function getTodayStr() {
  const d = new Date();
  const yyyy = d.getFullYear();
  const mm   = String(d.getMonth() + 1).padStart(2, "0");
  const dd   = String(d.getDate()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd}`;
}
function addDays(dateStr, n) {
  const d = new Date(dateStr);
  d.setDate(d.getDate() + n);
  return d.toISOString().slice(0, 10);
}
function timeToMin(t) {
  if (!t) return 0;
  const [h, m] = t.split(":");
  return Number(h) * 60 + Number(m);
}
function normalizeStatus(s) {
  return (s ?? "available").toLowerCase();
}

// ─────────────────────────────────────────────────────────────────
//  Star display (read-only)
// ─────────────────────────────────────────────────────────────────
function StarDisplay({ value, size = 14 }) {
  return (
    <span className="rev-stars-display" aria-label={`${value} sao`}>
      {[1, 2, 3, 4, 5].map((n) => (
        <Icon key={n} name="star" size={size} fill={n <= value} style={{ color: n <= value ? "var(--star)" : "var(--surface-3)" }} />
      ))}
    </span>
  );
}

// ─────────────────────────────────────────────────────────────────
//  Rating badge (điểm trung bình)
// ─────────────────────────────────────────────────────────────────
function RatingBadge({ avg, count }) {
  if (avg == null) return null;
  return (
    <span className="fac-rating">
      <Icon name="star" size={13} fill style={{ color: "var(--star)" }} />
      <b>{avg.toFixed(1)}</b>
      <span className="muted">({count} đánh giá)</span>
    </span>
  );
}

// ─────────────────────────────────────────────────────────────────
//  Tab đánh giá
// ─────────────────────────────────────────────────────────────────
const REVIEWS_PAGE_LIMIT = 10;

function ReviewsTab({ facilityId }) {
  const [reviews, setReviews]       = useState([]);
  const [status, setStatus]         = useState("loading");
  const [page, setPage]             = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [total, setTotal]           = useState(0);

  const reqId = useRef(0);

  const load = useCallback(async (pg) => {
    const my = ++reqId.current;
    setStatus("loading");
    try {
      const res = await getFacilityReviews(facilityId, { page: pg, limit: REVIEWS_PAGE_LIMIT });
      if (my !== reqId.current) return;
      setReviews(res.data ?? []);
      setTotal(res.meta?.total ?? 0);
      setTotalPages(res.meta?.total_pages ?? 1);
      setStatus("ready");
    } catch {
      if (my !== reqId.current) return;
      setStatus("error");
    }
  }, [facilityId]);

  useEffect(() => {
    load(1);
    return () => { ++reqId.current; }; // bỏ qua phản hồi sau khi unmount
  }, [load]);

  const goTo = (pg) => { setPage(pg); load(pg); };

  if (status === "loading") {
    return <div className="skel" style={{ height: 120, marginTop: 16 }} aria-busy="true" aria-label="Đang tải đánh giá" />;
  }
  if (status === "error") {
    return (
      <div className="notice notice--danger" role="alert" style={{ marginTop: 16 }}>
        <Icon name="alert" size={16} /> Không tải được đánh giá.
        <button className="btn btn--sm" type="button" onClick={() => load(page)} style={{ marginLeft: 8 }}>Thử lại</button>
      </div>
    );
  }
  if (reviews.length === 0) {
    return <p className="muted" style={{ marginTop: 20, textAlign: "center" }}>Chưa có đánh giá nào.</p>;
  }

  return (
    <div style={{ marginTop: 16 }}>
      <p className="small muted" style={{ marginBottom: 12 }}>{total} đánh giá</p>
      <div className="reviews-list">
        {reviews.map((r) => (
          <div key={r.id} className="review-item">
            <div className="review-item__head">
              <span className="avatar avatar--sm">{r.reviewer_name?.trim().split(/\s+/).pop()?.charAt(0).toUpperCase() || "?"}</span>
              <div>
                <div style={{ fontWeight: 500, fontSize: 14 }}>{r.reviewer_name}</div>
                <div className="small muted">
                  {new Date(r.created_at).toLocaleDateString("vi-VN", { day: "2-digit", month: "2-digit", year: "numeric" })}
                </div>
              </div>
              <StarDisplay value={r.rating} />
            </div>
            {r.comment && <p className="review-item__comment">{r.comment}</p>}
          </div>
        ))}
      </div>

      {/* Phân trang đơn giản */}
      {totalPages > 1 && (
        <div className="rev-pager">
          <button className="btn btn--sm" disabled={page <= 1} onClick={() => goTo(page - 1)}>
            <Icon name="chevL" size={14} /> Trước
          </button>
          <span className="small muted">Trang {page}/{totalPages}</span>
          <button className="btn btn--sm" disabled={page >= totalPages} onClick={() => goTo(page + 1)}>
            Sau <Icon name="chevR" size={14} />
          </button>
        </div>
      )}
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────
//  COMPONENT
// ─────────────────────────────────────────────────────────────────
export default function CourtDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { state: backState } = useLocation(); // { courtId, playDate } khi bị 409 quay về
  const today = getTodayStr();
  const dates = useMemo(
    () => Array.from({ length: 7 }, (_, i) => addDays(today, i)),
    [today]
  );

  // ── Facility ──
  const [facility, setFacility]           = useState(null);
  const [facilityStatus, setFacilityStatus] = useState("loading");
  const [facilityError, setFacilityError]   = useState("");

  // ── Reviews stats (avg + count) — lấy từ facility response, không tự tính ──
  const [reviewStats, setReviewStats] = useState({ avg: null, count: 0 });

  // ── Tab ──
  const [tab, setTab] = useState("booking"); // "booking" | "reviews"

  // ── Services ──
  const [services, setServices]   = useState([]);
  const [serviceQty, setServiceQty] = useState({});

  // ── Slots ──
  const [selectedDate, setSelectedDate] = useState(
  dates.includes(backState?.playDate) ? backState.playDate : today
);
  const [selectedCourt, setSelectedCourt] = useState(null);
  const [slots, setSlots]                 = useState([]);
  const [slotsStatus, setSlotsStatus]     = useState("idle");
  const [slotsError, setSlotsError]       = useState("");

  // ── Chọn slot ──
  const [selectedSlots, setSelectedSlots] = useState([]);

  // ── Tính giá preview ──
  const [priceData, setPriceData]     = useState(null);
  const [priceStatus, setPriceStatus] = useState("idle");

  // ── Load facility + services ──
  useEffect(() => {
    let cancelled = false;
    setFacilityStatus("loading");
    Promise.all([getFacility(id), getFacilityServices(id)])
      .then(([fRes, sRes]) => {
        if (cancelled) return;
        const f = fRes.data;
        setFacility(f);
        // avg_rating và review_count do server tính, không tự tính ở FE
        setReviewStats({ avg: f.avg_rating ?? null, count: f.review_count ?? 0 });
        const firstActive = (f.courts ?? []).find((c) => c.is_active !== false);
        const backCourt = (f.courts ?? []).find(
          (c) => c.id === backState?.courtId && c.is_active !== false
        );
        // Chỉ tự chọn sân đang hoạt động; sân tạm ngưng do backend trả cho chủ cơ sở
        // không bao giờ được chọn — GET /courts/{id}/slots trả 404 với sân tạm ngưng.
        setSelectedCourt(backCourt?.id ?? firstActive?.id ?? null);
        setFacilityStatus("ready");
        const svcs = sRes.data ?? [];
        setServices(svcs);
        const initQty = {};
        svcs.forEach((s) => { initQty[s.id] = 0; });
        setServiceQty(initQty);
      })
      .catch((err) => {
        if (cancelled) return;
        setFacilityError(err.message || "Không tải được thông tin cơ sở.");
        setFacilityStatus("error");
      });
    return () => { cancelled = true; };
  }, [id]);

  // ── Load slots ──
  const slotsReqId = useRef(0);

  const loadSlots = useCallback(async (courtId, date) => {
    if (!courtId) return;
    const myReq = ++slotsReqId.current;
    setSlotsStatus("loading");
    setSlotsError("");
    setSelectedSlots([]);
    setPriceData(null);
    try {
      const res = await getCourtSlots(courtId, date);
      if (myReq !== slotsReqId.current) return;
      setSlots(res.data?.slots ?? []);
      setSlotsStatus("ready");
    } catch (err) {
      if (myReq !== slotsReqId.current) return;
      setSlotsError(err.message || "Không tải được lịch khung giờ.");
      setSlotsStatus("error");
      setSlots([]);
    }
  }, []);

  useEffect(() => {
    if (!selectedCourt || !selectedDate) return;
    // Sân đang chọn đã bị tạm ngưng (dữ liệu facility mới về) thì không gọi API khung giờ
    const chosen = (facility?.courts ?? []).find((c) => c.id === selectedCourt);
    if (chosen && chosen.is_active === false) return;
    loadSlots(selectedCourt, selectedDate);
  }, [selectedCourt, selectedDate, facility, loadSlots]);

  // ── Slots đã chọn, sort theo start_time ──
  const selectedSlotsSorted = useMemo(() =>
    [...selectedSlots].sort((a, b) => {
      const sa = slots.find((s) => s.time_slot_id === a);
      const sb = slots.find((s) => s.time_slot_id === b);
      return timeToMin(sa?.start_time) - timeToMin(sb?.start_time);
    }),
    [selectedSlots, slots]
  );

  const servicesPayload = useMemo(() =>
    Object.entries(serviceQty)
      .filter(([, qty]) => qty > 0)
      .map(([service_id, quantity]) => ({ service_id: Number(service_id), quantity })),
    [serviceQty]
  );

  // ── Gọi calculate-price khi slot / dịch vụ thay đổi ──
  // API này yêu cầu đăng nhập; khi chưa có token thì không gọi để tránh 401 redirect.
  useEffect(() => {
    if (selectedSlotsSorted.length === 0 || !selectedCourt) {
      setPriceData(null);
      setPriceStatus("idle");
      return;
    }
    if (!localStorage.getItem("access_token")) {
      setPriceData(null);
      setPriceStatus("guest");
      return;
    }
    let cancelled = false;
    setPriceStatus("loading");
    calculatePrice({
      court_id: selectedCourt,
      play_date: selectedDate,
      time_slot_ids: selectedSlotsSorted,
      services: servicesPayload,
    })
      .then((res) => { if (!cancelled) { setPriceData(res.data); setPriceStatus("ready"); } })
      .catch(() => { if (!cancelled) setPriceStatus("error"); });
    return () => { cancelled = true; };
  }, [selectedSlotsSorted, servicesPayload, selectedCourt, selectedDate]);

  // ── Đổi sân / ngày ──
  const handleCourtChange = (cid) => { setSelectedCourt(cid); setSelectedSlots([]); setPriceData(null); };
  const handleDateChange  = (d)   => { setSelectedDate(d);    setSelectedSlots([]); setPriceData(null); };

  // ── Chọn slot liên tiếp (so theo time, không phải index) ──
  const handleSlotClick = (slot) => {
    if (normalizeStatus(slot.status) !== "available") return;
    setSelectedSlots((prev) => {
      if (prev.length === 0) return [slot.time_slot_id];
      const prevObjs = prev
        .map((sid) => slots.find((s) => s.time_slot_id === sid))
        .filter(Boolean)
        .sort((a, b) => timeToMin(a.start_time) - timeToMin(b.start_time));
      const first = prevObjs[0];
      const last  = prevObjs[prevObjs.length - 1];
      if (prev.includes(slot.time_slot_id)) {
        if (slot.time_slot_id === first.time_slot_id || slot.time_slot_id === last.time_slot_id)
          return prev.filter((sid) => sid !== slot.time_slot_id);
        return [slot.time_slot_id];
      }
      if (timeToMin(slot.end_time)   === timeToMin(first.start_time)) return [...prev, slot.time_slot_id];
      if (timeToMin(slot.start_time) === timeToMin(last.end_time))    return [...prev, slot.time_slot_id];
      return [slot.time_slot_id];
    });
  };

  // ── Dịch vụ ──
  const handleQtyChange = (serviceId, delta) => {
    setServiceQty((prev) => ({ ...prev, [serviceId]: Math.max(0, (prev[serviceId] ?? 0) + delta) }));
  };

  // ── Tiếp tục → navigate sang trang xác nhận ──
  // Chưa đăng nhập: chuyển /login kèm payload trong router state —
  // LoginPage sẽ forward payload sang /booking/confirm sau khi đăng nhập.
  // Không dùng sessionStorage: tránh khôi phục nhầm cho phiên đăng nhập khác.
  const handleProceed = () => {
    const payload = {
      facilityId:  id,
      courtId:     selectedCourt,
      playDate:    selectedDate,
      timeSlotIds: selectedSlotsSorted,
      services:    servicesPayload,
    };
    if (!localStorage.getItem("access_token")) {
      navigate("/login", {
        state: { from: "/booking/confirm", fromState: payload },
      });
      return;
    }
    navigate("/booking/confirm", { state: payload });
  };

  // ── Render guards ──
  if (facilityStatus === "loading") {
    return (
      <main className="page"><div className="wrap" aria-busy="true" aria-label="Đang tải thông tin cơ sở">
        <div className="skel" style={{ height: 220 }} />
      </div></main>
    );
  }
  if (facilityStatus === "error") {
    return (
      <main className="page"><div className="wrap">
        <div className="notice notice--danger" role="alert">
          <Icon name="alert" size={16} />{facilityError}
        </div>
        <p><Link to="/courts" className="link">← Quay lại tìm sân</Link></p>
      </div></main>
    );
  }

  const courts = facility.courts ?? [];
  const courtTypes = [...new Set(courts.map((c) => c.court_type).filter(Boolean))];
  const selectedSlotObjs = selectedSlotsSorted
    .map((sid) => slots.find((s) => s.time_slot_id === sid)).filter(Boolean);
  const startTimeFmt = selectedSlotObjs.length ? formatTime(selectedSlotObjs[0].start_time) : "";
  const endTimeFmt   = selectedSlotObjs.length ? formatTime(selectedSlotObjs[selectedSlotObjs.length - 1].end_time) : "";
  const hasLocation  = facility.latitude != null && facility.longitude != null;

  return (
    <main className="page">
      <div className="wrap">
        <div className="crumbs">
          <Link to="/courts">← Quay lại tìm sân</Link>
        </div>

        <PhotoGallery key={facility.id} photos={facility.photos} name={facility.name} />

        {/* Header cơ sở + bản đồ */}
        <header className="fhead" style={{ marginBottom: 20 }}>
          <div className="fhead__text">
            <h1>{facility.name}</h1>
            <div className="row small ink2" style={{ "--gap": "14px" }}>
              <span className="row" style={{ "--gap": "5px" }}>
                <Icon name="pin" size={15} />
                {[facility.address, facility.district, facility.city].filter(Boolean).join(", ")}
              </span>
              <span className="row" style={{ "--gap": "5px" }}>
                <Icon name="clock" size={15} />
                <span className="mono">{formatTime(facility.open_time)} – {formatTime(facility.close_time)}</span>
              </span>
            </div>
            {courtTypes.length > 0 && (
              <div className="chips">
                {courtTypes.map((t) => <span key={t} className="chip chip--static">{t}</span>)}
              </div>
            )}
            {facility.description && <p className="ink2">{facility.description}</p>}
            <RatingBadge avg={reviewStats.avg} count={reviewStats.count} />
          </div>

          {hasLocation && (
            <div className="fmap">
              <MapContainer center={[facility.latitude, facility.longitude]} zoom={15} scrollWheelZoom={false}>
                <TileLayer
                  url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
                  attribution='&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap contributors</a>'
                />
                <Marker position={[facility.latitude, facility.longitude]}>
                  <Popup><strong>{facility.name}</strong><br />{facility.address}</Popup>
                </Marker>
              </MapContainer>
            </div>
          )}
        </header>

        {/* Tab điều hướng */}
        <div className="fac-tabs" role="tablist" aria-label="Chế độ xem">
          <button
            role="tab"
            type="button"
            className={"fac-tab" + (tab === "booking" ? " on" : "")}
            aria-selected={tab === "booking"}
            onClick={() => setTab("booking")}
          >
            Đặt sân
          </button>
          <button
            role="tab"
            type="button"
            className={"fac-tab" + (tab === "reviews" ? " on" : "")}
            aria-selected={tab === "reviews"}
            onClick={() => setTab("reviews")}
          >
            Đánh giá{reviewStats.count > 0 && <span className="fac-tab__count">{reviewStats.count}</span>}
          </button>
        </div>

        {/* Tab: Đánh giá */}
        {tab === "reviews" && <ReviewsTab key={id} facilityId={id} />}

        {/* Tab: Đặt sân */}
        {tab === "booking" && courts.length === 0 && (
          <div className="empty"><p>Cơ sở này chưa có sân con nào.</p></div>
        )}
        {tab === "booking" && courts.length > 0 && !selectedCourt && (
          <div className="empty"><p>Các sân của cơ sở đang tạm ngưng.</p></div>
        )}
        {tab === "booking" && courts.length > 0 && selectedCourt && (
          <>
            <section className="card fboard" aria-label="Chọn sân và khung giờ">
              <h2>Chọn sân & khung giờ</h2>

              {/* Chọn sân con */}
              <div className="chips" role="group" aria-label="Chọn sân">
                {courts.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    className={"chip" + (selectedCourt === c.id ? " on" : "")}
                    aria-pressed={selectedCourt === c.id}
                    onClick={() => c.is_active !== false && handleCourtChange(c.id)}
                    disabled={c.is_active === false}
                    title={c.is_active === false ? "Sân đang tạm ngưng" : c.court_type}
                  >
                    {c.name}
                    <span className="muted">{c.court_type ?? c.environment}</span>
                  </button>
                ))}
              </div>

              {selectedCourt && (
                <CourtPhotos
                  courtId={selectedCourt}
                  courtName={courts.find((c) => c.id === selectedCourt)?.name ?? "Sân"}
                  facilityPhotos={facility.photos}
                  facilityName={facility.name}
                />
              )}

              <div className="fboard__top">
                <DayStrip dates={dates} value={selectedDate} onChange={handleDateChange} />
                <SlotLegend />
              </div>

              {/* Lưới slot */}
              <div className="fboard__grid">
                {slotsStatus === "loading" && (
                  <div className="skel" style={{ height: 76 }} aria-busy="true" aria-label="Đang tải lịch" />
                )}
                {slotsStatus === "error" && (
                  <div className="notice notice--danger" role="alert">
                    <Icon name="alert" size={16} />
                    <span>{slotsError}</span>
                    <button className="btn btn--sm" type="button" onClick={() => loadSlots(selectedCourt, selectedDate)}>
                      Thử lại
                    </button>
                  </div>
                )}
                {slotsStatus === "ready" && (
                  <SlotGrid
                    slots={slots}
                    selected={selectedSlots}
                    onToggle={(slotId) => handleSlotClick(slots.find((s) => s.time_slot_id === slotId))}
                  />
                )}
              </div>
              {slotsStatus === "ready" && slots.length > 0 && (
                <p className="muted small">Chỉ chọn được các khung liên tiếp trên cùng một sân.</p>
              )}
            </section>

            {/* Dịch vụ đi kèm */}
            {services.length > 0 && selectedSlots.length > 0 && (
              <section className="card" style={{ marginTop: 20 }}>
                <h3>Dịch vụ đi kèm <span className="muted small">(tùy chọn)</span></h3>
                {services.map((svc) => (
                  <div key={svc.id} className="bill-row" style={{ alignItems: "center" }}>
                    <span>{svc.name}<small>{formatVnd(svc.unit_price)} / {svc.unit}</small></span>
                    <span className="stepper">
                      <button type="button" className="btn btn--sm" aria-label={`Bớt ${svc.name}`} onClick={() => handleQtyChange(svc.id, -1)} disabled={!serviceQty[svc.id]}>−</button>
                      <b>{serviceQty[svc.id] ?? 0}</b>
                      <button type="button" className="btn btn--sm" aria-label={`Thêm ${svc.name}`} onClick={() => handleQtyChange(svc.id, 1)}>+</button>
                    </span>
                  </div>
                ))}
              </section>
            )}

            {/* Thanh tóm tắt + nút Tiếp tục */}
            {selectedSlots.length > 0 && (
              <div className="fbar is-on" role="region" aria-label="Tóm tắt đặt sân">
                <div className="fbar__text">
                  {priceStatus === "loading" && <span className="muted small">Đang tính giá...</span>}
                  {priceStatus === "error" && (
                    <span className="small ink2">
                      Không tính được giá. Chọn lại khung giờ để thử lại.
                    </span>
                  )}
                  {priceStatus === "ready" && priceData && (
                    <>
                      <span className="small ink2 mono">{startTimeFmt} – {endTimeFmt}</span>
                      <b className="mono">{formatVnd(priceData.pricing_summary.grand_total_amount)}</b>
                    </>
                  )}
                  {priceStatus === "guest" && (
                    <span className="small ink2">
                      <button type="button" className="link" onClick={handleProceed}>
                        Đăng nhập
                      </button>{" "}
                      để xem tổng tiền
                    </span>
                  )}
                </div>
                <button
                  className="btn btn--primary btn--lg"
                  type="button"
                  onClick={handleProceed}
                  disabled={priceStatus !== "ready" && priceStatus !== "guest"}
                >
                  Tiếp tục <Icon name="arrowR" size={16} />
                </button>
              </div>
            )}
          </>
        )}
      </div>
    </main>
  );
}
