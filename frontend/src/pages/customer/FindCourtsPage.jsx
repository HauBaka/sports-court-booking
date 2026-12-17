import { useEffect, useState, useCallback } from "react";
import { Link } from "react-router-dom";
import { MapContainer, TileLayer, Marker, Popup } from "react-leaflet";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { listFacilities } from "../../services/facilityService";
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

const PAGE_LIMIT = 10;

export default function FindCourtsPage() {
  // ── Bộ lọc (đang nhập) ──
  const [search,  setSearch]  = useState("");
  const [city,    setCity]    = useState("");
  const [sportId, setSportId] = useState("");

  // ── Params đã áp dụng ──
  const [applied, setApplied] = useState({ search: "", city: "", sportId: "" });

  // ── Phân trang ──
  const [page,       setPage]       = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [total,      setTotal]      = useState(0);

  // ── Dữ liệu ──
  const [items,    setItems]    = useState([]);
  const [status,   setStatus]   = useState("loading");
  const [errorMsg, setErrorMsg] = useState("");

  const fetchFacilities = useCallback(async (params, pg) => {
    setStatus("loading");
    try {
      const query = { page: pg, limit: PAGE_LIMIT };
      if (params.search.trim())  query.search   = params.search.trim();
      if (params.city.trim())    query.city     = params.city.trim();
      if (params.sportId !== "") query.sport_id = params.sportId;
      const res = await listFacilities(query);
      setItems(res.data ?? []);
      setTotal(res.meta?.total ?? 0);
      setTotalPages(res.meta?.total_pages ?? 1);
      setStatus("ready");
    } catch {
      setErrorMsg("Không tải được danh sách sân. Vui lòng thử lại.");
      setStatus("error");
    }
  }, []);

  useEffect(() => { fetchFacilities(applied, 1); }, [fetchFacilities]); // eslint-disable-line

  const goToPage = (pg) => {
    setPage(pg);
    fetchFacilities(applied, pg);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const handleSearch = () => {
    const params = { search, city, sportId };
    setApplied(params);
    setPage(1);
    fetchFacilities(params, 1);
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
                {[0, 1, 2, 3].map((i) => <div key={i} className="skel" style={{ height: 150 }} />)}
              </div>
            )}

            {status === "error" && (
              <div className="notice notice--danger" role="alert">
                <Icon name="alert" size={16} />
                <span>{errorMsg}</span>
                <button className="btn btn--sm" type="button" onClick={() => fetchFacilities(applied, page)}>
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
            <FacilitiesMap facilities={items} />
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
    <Link className="card fac fac--noimg" to={`/courts/${facility.id}`}>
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
            {facility.total_courts != null && (
              <span className="badge badge--deposited">{facility.total_courts} sân</span>
            )}
            {hasRating ? (
              <span className="fac-rating">
                <Icon name="star" size={13} fill style={{ color: "var(--accent)" }} />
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

function FacilitiesMap({ facilities }) {
  const pinned = facilities.filter((f) => f.latitude != null && f.longitude != null);
  const center = pinned.length > 0
    ? [
        pinned.reduce((s, f) => s + f.latitude,  0) / pinned.length,
        pinned.reduce((s, f) => s + f.longitude, 0) / pinned.length,
      ]
    : DEFAULT_CENTER;

  return (
    <MapContainer center={center} zoom={DEFAULT_ZOOM} key={center.join(",")}>
      <TileLayer
        url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
        attribution='&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap contributors</a>'
      />
      {pinned.map((f) => (
        <Marker key={f.id} position={[f.latitude, f.longitude]}>
          <Popup>
            <div>
              <strong>{f.name}</strong>
              <p>{f.address}</p>
              {[f.district, f.city].filter(Boolean).length > 0 && (
                <p>{[f.district, f.city].filter(Boolean).join(", ")}</p>
              )}
              <a className="link" href={`/courts/${f.id}`}>Xem chi tiết →</a>
            </div>
          </Popup>
        </Marker>
      ))}
    </MapContainer>
  );
}
