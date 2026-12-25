import { useEffect, useState, useCallback, useRef } from "react";
import { Link } from "react-router-dom";
import { MapContainer, TileLayer, Marker, Popup, Circle } from "react-leaflet";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import axios from "axios";
import { listFacilities } from "../../services/facilityService";
import CoverImage from "../../components/ui/CoverImage";
import { formatVnd } from "../../utils/format";
import Icon from "../../components/ui/Icon";
import Pager from "../../components/ui/Pager";
import Select from "../../components/ui/Select";

delete L.Icon.Default.prototype._getIconUrl;
L.Icon.Default.mergeOptions({
  iconUrl: "https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon.png",
  iconRetinaUrl: "https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon-2x.png",
  shadowUrl: "https://unpkg.com/leaflet@1.9.4/dist/images/marker-shadow.png",
});

const SPORTS = [
  { id: "",  name: "Tất cả môn" },
  { id: 1,   name: "Cầu lông" },
  { id: 2,   name: "Pickleball" },
  { id: 3,   name: "Bóng đá mini" },
];

const RADIUS_OPTIONS = [
  { value: 3,  label: "3 km" },
  { value: 5,  label: "5 km" },
  { value: 10, label: "10 km" },
];

const PAGE_LIMIT = 10;

export default function FindCourtsPage() {
  // ── Bộ lọc (đang nhập) ──
  const [search,  setSearch]  = useState("");
  const [city,    setCity]    = useState("");
  const [sportId, setSportId] = useState("");

  // ── Params đã áp dụng ──
  const [applied, setApplied] = useState({ search: "", city: "", sportId: "" });

  // ── Gần tôi ──
  const [nearMe,       setNearMe]       = useState(false);   // chế độ đang bật
  const [radiusKm,     setRadiusKm]     = useState(5);       // bán kính đang chọn
  const [userPos,      setUserPos]      = useState(null);    // { lat, lng }
  const [geoStatus,    setGeoStatus]    = useState("idle");  // idle | locating
  const [geoError,     setGeoError]     = useState("");

  // ── Phân trang ──
  const [page,       setPage]       = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [total,      setTotal]      = useState(0);

  // ── Dữ liệu ──
  const [items,    setItems]    = useState([]);
  const [status,   setStatus]   = useState("loading");
  const [errorMsg, setErrorMsg] = useState("");

  const geoErrorTimerRef = useRef(null);
  const abortRef         = useRef(null);
  const appliedRef       = useRef(applied);
  const radiusKmRef      = useRef(radiusKm);

  useEffect(() => { appliedRef.current  = applied;  }, [applied]);
  useEffect(() => { radiusKmRef.current = radiusKm; }, [radiusKm]);

  const showGeoError = (msg) => {
    clearTimeout(geoErrorTimerRef.current);
    setGeoError(msg);
    geoErrorTimerRef.current = setTimeout(() => setGeoError(""), 4000);
  };

  const fetchFacilities = useCallback(async (params, pg, pos, radius) => {
    // Hủy request đang chạy (nếu có) trước khi gửi request mới
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setStatus("loading");
    try {
      const query = { page: pg, limit: PAGE_LIMIT };
      if (params.search.trim())  query.search   = params.search.trim();
      if (params.city.trim())    query.city     = params.city.trim();
      if (params.sportId !== "") query.sport_id = params.sportId;
      if (pos) {
        query.lat       = pos.lat;
        query.lng       = pos.lng;
        query.radius_km = radius;
      }
      const res = await listFacilities(query, controller.signal);
      setItems(res.data ?? []);
      setTotal(res.meta?.total ?? 0);
      setTotalPages(res.meta?.total_pages ?? 1);
      setStatus("ready");
    } catch (err) {
      if (axios.isCancel(err)) return; // request bị hủy chủ động — bỏ qua
      setErrorMsg("Không tải được danh sách sân. Vui lòng thử lại.");
      setStatus("error");
    }
  }, []);

  useEffect(() => { fetchFacilities(applied, 1, null, null); }, [fetchFacilities]); // eslint-disable-line

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
      clearTimeout(geoErrorTimerRef.current);
    };
  }, []);

  const goToPage = (pg) => {
    setPage(pg);
    fetchFacilities(applied, pg, nearMe ? userPos : null, radiusKm);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const handleSearch = () => {
    const params = { search, city, sportId };
    setApplied(params);
    setPage(1);
    // Nếu đang bật gần tôi thì vẫn giữ vị trí, chỉ cập nhật bộ lọc văn bản
    fetchFacilities(params, 1, nearMe ? userPos : null, radiusKm);
  };

  // ── Xử lý nút "Gần tôi" ──
  const handleNearMe = () => {
    if (nearMe) {
      // Tắt chế độ gần tôi
      setNearMe(false);
      setUserPos(null);
      setGeoStatus("idle");
      clearTimeout(geoErrorTimerRef.current);
      setGeoError("");
      setPage(1);
      fetchFacilities(applied, 1, null, null);
      return;
    }

    if (!navigator.geolocation) {
      showGeoError("Trình duyệt của bạn không hỗ trợ định vị.");
      return;
    }

    setGeoStatus("locating");
    setGeoError("");
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const coords = { lat: pos.coords.latitude, lng: pos.coords.longitude };
        setUserPos(coords);
        setNearMe(true);
        setGeoStatus("idle");
        setPage(1);
        fetchFacilities(appliedRef.current, 1, coords, radiusKmRef.current);
      },
      (err) => {
        setGeoStatus("idle");
        const msg = err.code === err.PERMISSION_DENIED
          ? "Bạn đã từ chối cấp quyền định vị."
          : err.code === err.POSITION_UNAVAILABLE
            ? "Không xác định được vị trí. Vui lòng thử lại."
            : "Hết thời gian lấy vị trí. Vui lòng thử lại.";
        showGeoError(msg);
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 }
    );
  };

  const handleRadiusChange = (newRadius) => {
    setRadiusKm(newRadius);
    if (nearMe && userPos) {
      setPage(1);
      fetchFacilities(applied, 1, userPos, newRadius);
    }
  };

  return (
    <main className="page">
      <div className="wrap">
        <h1 className="sr-only">Tìm sân thể thao</h1>

        {/* Bộ lọc */}
        <form
          className="sbar sbar--3"
          role="search"
          onSubmit={(e) => { e.preventDefault(); handleSearch(); }}
        >
          <div className="sbar__seg sbar__seg--q">
            <span>Tên cơ sở</span>
            <input
              type="text"
              aria-label="Tên cơ sở"
              placeholder="Nhập tên sân..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            {search && (
              <button className="sbar__clear" type="button" aria-label="Xóa tên cơ sở" onClick={() => setSearch("")}>
                <Icon name="x" size={12} />
              </button>
            )}
          </div>

          <div className="sbar__seg">
            <span>Thành phố</span>
            <input
              type="text"
              aria-label="Thành phố"
              placeholder="VD: Hồ Chí Minh"
              value={city}
              onChange={(e) => setCity(e.target.value)}
            />
            {city && (
              <button className="sbar__clear" type="button" aria-label="Xóa thành phố" onClick={() => setCity("")}>
                <Icon name="x" size={12} />
              </button>
            )}
          </div>

          <div className="sbar__seg">
            <span>Môn thể thao</span>
            <Select
              className="sbar__sel"
              aria-label="Môn thể thao"
              value={sportId}
              onChange={(e) => setSportId(e.target.value === "" ? "" : Number(e.target.value))}
            >
              {SPORTS.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </Select>
          </div>

          <button className="sbar__go" type="submit">
            <Icon name="search" size={18} />Tìm sân
          </button>
        </form>

        {/* Thanh Gần tôi */}
        <div className="nearme-bar">
          <button
            type="button"
            className={`nearme-bar__btn${nearMe ? " nearme-bar__btn--active" : ""}`}
            onClick={handleNearMe}
            disabled={geoStatus === "locating"}
            aria-pressed={nearMe}
          >
            {geoStatus === "locating" ? (
              <>
                <span className="nearme-bar__spinner" aria-hidden="true" />
                Đang định vị…
              </>
            ) : (
              <>
                <Icon name="pin" size={16} />
                {nearMe ? "Tắt Gần tôi" : "Gần tôi"}
              </>
            )}
          </button>

          {nearMe && (
            <div className="nearme-bar__radius" role="group" aria-label="Chọn bán kính">
              {RADIUS_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  className={`nearme-bar__chip${radiusKm === opt.value ? " nearme-bar__chip--active" : ""}`}
                  onClick={() => handleRadiusChange(opt.value)}
                  aria-pressed={radiusKm === opt.value}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          )}

          {geoError && (
            <span className="nearme-bar__error small" role="alert">
              <Icon name="alert" size={14} />{geoError}
            </span>
          )}

          {nearMe && userPos && (
            <span className="nearme-bar__info muted small">
              Hiển thị sân trong vòng {radiusKm} km quanh vị trí của bạn · sắp xếp theo khoảng cách
            </span>
          )}
        </div>

        {status === "ready" && (
          <div className="result-bar">
            <span className="muted small">
              <strong>{total}</strong> sân phù hợp
              {totalPages > 1 && <> · Trang {page}/{totalPages}</>}
            </span>
          </div>
        )}

        {/* Danh sách + bản đồ */}
        <div className="split split--search">
          <div className="results">
            {status === "loading" && (
              <div className="fac-grid" aria-busy="true" aria-label="Đang tải danh sách sân">
                {/* Cùng khung với FacilityCard để thẻ thật hiện ra không đẩy trang */}
                {[0, 1, 2, 3].map((i) => (
                  <div key={i} className="card fac fac--skel" aria-hidden="true">
                    <div className="fac__img skel" />
                    <div className="fac__body">
                      <div className="skel fac__line1" />
                      <div className="skel fac__line2" />
                      <div className="skel fac__line3" />
                    </div>
                  </div>
                ))}
              </div>
            )}

            {status === "error" && (
              <div className="notice notice--danger" role="alert">
                <Icon name="alert" size={16} />
                <span>{errorMsg}</span>
                <button className="btn btn--sm" type="button" onClick={() => fetchFacilities(applied, page, nearMe ? userPos : null, radiusKm)}>
                  Thử lại
                </button>
              </div>
            )}

            {status === "ready" && items.length === 0 && (
              <div className="empty">
                <p>Chưa có cơ sở nào.</p>
              </div>
            )}

            {status === "ready" && items.length > 0 && (
              <>
                <div className="fac-grid">
                  {items.map((facility) => <FacilityCard key={facility.id} facility={facility} />)}
                </div>
                {/* Pager đếm trang từ 0, API đếm từ 1 */}
                <Pager
                  page={page - 1}
                  pages={totalPages}
                  size={PAGE_LIMIT}
                  total={total}
                  onPage={(n) => goToPage(n + 1)}
                />
              </>
            )}
          </div>

          <div className="map">
            <FacilitiesMap facilities={items} userPos={nearMe ? userPos : null} radiusKm={radiusKm} />
          </div>
        </div>
      </div>
    </main>
  );
}

// ─────────────────────────────────────────────────────────────────
//  Card sân
// ─────────────────────────────────────────────────────────────────
function FacilityCard({ facility }) {
  const address  = [facility.district, facility.city].filter(Boolean).join(", ");
  const hasPrice = facility.min_price != null;
  const hasRating = facility.avg_rating != null;

  return (
    <Link className="card fac" to={`/courts/${facility.id}`}>
      <div className="fac__img">
        <CoverImage src={facility.cover_photo} />
      </div>
      <div className="fac__body">
        <h3>{facility.name}</h3>
        <div className="fac__addr small ink2">
          <Icon name="pin" size={14} />{address || facility.address}
        </div>

        <div className="fac__foot">
          <div className="price">
            {hasPrice ? (
              <>
                {formatVnd(facility.min_price)}
                {facility.max_price != null && facility.max_price !== facility.min_price && (
                  <> – {formatVnd(facility.max_price)}</>
                )}
                <small>/giờ</small>
              </>
            ) : (
              <small>Liên hệ để biết giá</small>
            )}
          </div>
          <div className="fac__foot-right">
            {facility.distance_km != null && (
              <span className="badge badge--distance">
                <Icon name="pin" size={12} />
                {facility.distance_km.toLocaleString("vi-VN", { maximumFractionDigits: 1 })} km
              </span>
            )}
            {facility.total_courts != null && (
              <span className="badge badge--deposited">{facility.total_courts} sân</span>
            )}
            {hasRating ? (
              <span className="fac-rating">
                <Icon name="star" size={13} fill style={{ color: "var(--star)" }} />
                <b>{facility.avg_rating.toFixed(1)}</b>
                <span className="muted">({facility.review_count})</span>
              </span>
            ) : (
              <span className="fac-rating fac-rating--none muted small">Chưa có đánh giá</span>
            )}
          </div>
        </div>
      </div>
    </Link>
  );
}

// ─────────────────────────────────────────────────────────────────
//  Bản đồ
// ─────────────────────────────────────────────────────────────────
const DEFAULT_CENTER = [10.7769, 106.7009];
const DEFAULT_ZOOM   = 12;

/** Icon marker vị trí người dùng (màu xanh dương) */
const userIcon = L.divIcon({
  className: "",
  html: `<div style="
    width:16px;height:16px;
    background:#2563eb;
    border:3px solid #fff;
    border-radius:50%;
    box-shadow:0 0 0 3px rgba(37,99,235,0.35);
  "></div>`,
  iconSize: [16, 16],
  iconAnchor: [8, 8],
});

function FacilitiesMap({ facilities, userPos, radiusKm }) {
  const pinned = facilities.filter((f) => f.latitude != null && f.longitude != null);

  // center: vị trí người dùng nếu có, không thì trung bình tọa độ các sân, fallback HCM.
  const center = userPos
    ? [userPos.lat, userPos.lng]
    : pinned.length > 0
      ? [
          pinned.reduce((s, f) => s + f.latitude,  0) / pinned.length,
          pinned.reduce((s, f) => s + f.longitude, 0) / pinned.length,
        ]
      : DEFAULT_CENTER;

  // mapKey khi có userPos: cố định theo tọa độ người dùng → không remount khi đổi bán kính/phân trang.
  // mapKey khi không có userPos: theo trung bình làm tròn → remount khi kết quả lọc thay đổi vùng.
  const mapKey = userPos
    ? `user:${userPos.lat},${userPos.lng}`
    : `avg:${center[0].toFixed(2)},${center[1].toFixed(2)}`;

  return (
    <MapContainer center={center} zoom={DEFAULT_ZOOM} key={mapKey} data-mapkey={mapKey}>
      <TileLayer
        url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
        attribution='&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap contributors</a>'
      />

      {/* Vị trí người dùng + vòng tròn bán kính */}
      {userPos && (
        <>
          <Circle
            center={[userPos.lat, userPos.lng]}
            radius={radiusKm * 1000}
            pathOptions={{ color: "#2563eb", fillColor: "#2563eb", fillOpacity: 0.07, weight: 1.5 }}
          />
          <Marker position={[userPos.lat, userPos.lng]} icon={userIcon}>
            <Popup>
              <strong>Vị trí của bạn</strong>
              <br />
              <span className="muted small">Bán kính tìm kiếm: {radiusKm} km</span>
            </Popup>
          </Marker>
        </>
      )}

      {/* Marker các cơ sở */}
      {pinned.map((f) => (
        <Marker key={f.id} position={[f.latitude, f.longitude]}>
          <Popup>
            <div>
              <strong>{f.name}</strong>
              <p>{f.address}</p>
              {[f.district, f.city].filter(Boolean).length > 0 && (
                <p>{[f.district, f.city].filter(Boolean).join(", ")}</p>
              )}
              {f.distance_km != null && (
                <p className="muted small">Cách bạn {f.distance_km.toLocaleString("vi-VN", { maximumFractionDigits: 1 })} km</p>
              )}
              <a className="link" href={`/courts/${f.id}`}>Xem chi tiết →</a>
            </div>
          </Popup>
        </Marker>
      ))}
    </MapContainer>
  );
}
