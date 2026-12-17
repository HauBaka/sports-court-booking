import { useState, useEffect, useMemo, useCallback } from "react";
import { useParams, Link, useNavigate, useLocation } from "react-router-dom";
import { MapContainer, TileLayer, Marker, Popup } from "react-leaflet";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { getFacility, getFacilityServices } from "../../services/facilityService";
import { getCourtSlots } from "../../services/courtService";
import { calculatePrice } from "../../services/bookingService";
import { formatTime, formatVnd } from "../../utils/format";
import Icon from "../../components/ui/Icon";
import DayStrip from "../../components/DayStrip";
import SlotGrid, { SlotLegend } from "../../components/SlotGrid";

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
        const firstActive = (f.courts ?? []).find((c) => c.is_active !== false);
        const backCourt = (f.courts ?? []).find(
          (c) => c.id === backState?.courtId && c.is_active !== false
        );
        setSelectedCourt(backCourt?.id ?? firstActive?.id ?? f.courts?.[0]?.id ?? null);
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
  const loadSlots = useCallback(async (courtId, date) => {
    if (!courtId) return;
    setSlotsStatus("loading");
    setSlotsError("");
    setSelectedSlots([]);
    setPriceData(null);
    try {
      const res = await getCourtSlots(courtId, date);
      setSlots(res.data?.slots ?? []);
      setSlotsStatus("ready");
    } catch (err) {
      setSlotsError(err.message || "Không tải được lịch khung giờ.");
      setSlotsStatus("error");
      setSlots([]);
    }
  }, []);

  useEffect(() => {
    if (selectedCourt && selectedDate) loadSlots(selectedCourt, selectedDate);
  }, [selectedCourt, selectedDate, loadSlots]);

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

        {/* Khu vực chọn sân & khung giờ */}
        {courts.length === 0 ? (
          <div className="empty"><p>Cơ sở này chưa có sân con nào.</p></div>
        ) : (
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
                      Không tính được giá.{" "}
                      <button type="button" className="link" onClick={() => setPriceStatus("idle")}>
                        Chọn lại khung giờ để thử lại
                      </button>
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
