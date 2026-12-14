import { useEffect, useState } from "react";
import { Link, useLocation, useNavigate, useOutletContext, useParams } from "react-router-dom";
import { Icon } from "../../components/ui";
import { getCourt } from "../../services/courtService";
import { getFacility } from "../../services/facilityService";
import { formatTime } from "../../utils/format";

const SPORTS = [
  { id: 1, label: "Cầu lông" },
  { id: 2, label: "Pickleball" },
  { id: 3, label: "Bóng đá mini" },
];
const SPORT_LABEL = Object.fromEntries(SPORTS.map((s) => [s.id, s.label]));

export default function CourtDetailPage() {
  const { courtId } = useParams();
  const { user } = useOutletContext();
  const navigate = useNavigate();
  const location = useLocation();

  const [court, setCourt] = useState(null);
  const [facility, setFacility] = useState(null);
  const [loadStatus, setLoadStatus] = useState("loading");
  const [loadError, setLoadError] = useState("");

  useEffect(() => {
    let cancelled = false;
    setLoadStatus("loading");
    setLoadError("");

    // Nếu vừa lưu từ CourtEditPage, dùng dữ liệu mới trả về luôn
    const fresh = location.state?.updatedCourt;

    getCourt(courtId)
      .then(async (res) => {
        if (cancelled) return;
        const c = fresh ?? res.data;
        const fRes = await getFacility(c.facility_id);
        if (cancelled) return;
        const f = fRes.data;
        if (f.owner_id !== user.id) {
          navigate("/owner/facilities", { replace: true });
          return;
        }
        setCourt(c);
        setFacility(f);
        setLoadStatus("ready");
      })
      .catch((err) => {
        if (cancelled) return;
        if (err.code === "RESOURCE_NOT_FOUND") {
          navigate("/owner/facilities", { replace: true });
        } else {
          setLoadError(err.message || "Không tải được thông tin sân.");
          setLoadStatus("error");
        }
      });

    return () => { cancelled = true; };
  }, [courtId, user.id, navigate]);

  if (loadStatus === "loading") {
    return (
      <div className="page-head" aria-busy="true">
        <div className="skel" style={{ width: 200, height: 28 }} />
      </div>
    );
  }

  if (loadStatus === "error") {
    return (
      <div className="notice notice--danger" role="alert">
        <Icon name="alert" size={16} />{loadError}
        <Link className="btn btn--sm btn--ghost" style={{ marginLeft: "auto" }} to="/owner/facilities">Quay lại</Link>
      </div>
    );
  }

  const envLabel = court.environment === "INDOOR" ? "Trong nhà" : "Ngoài trời";

  return (
    <>
      <div className="page-head">
        <div>
          <Link className="small muted" to={`/owner/facilities/${facility.id}`}>← {facility.name}</Link>
          <h1>{court.name}</h1>
        </div>
        <Link className="btn btn--primary" to={`/owner/courts/${court.id}/edit`}>
          <Icon name="edit" size={16} />Sửa thông tin
        </Link>
      </div>

      {location.state?.updatedCourt && (
        <div className="notice notice--ok" role="status" style={{ marginBottom: 16 }}>
          Đã lưu thay đổi thành công.
        </div>
      )}

      <section className="card">
        <div className="card__head"><h2>Thông tin sân</h2></div>
        <dl className="kv">
          <dt>Tên sân</dt>
          <dd>{court.name}</dd>
          <dt>Môn</dt>
          <dd>{SPORT_LABEL[court.sport_id] ?? `#${court.sport_id}`}</dd>
          <dt>Loại</dt>
          <dd className="ink2">{[court.court_type, envLabel].filter(Boolean).join(" · ")}</dd>
          <dt>Giờ</dt>
          <dd className="mono">{formatTime(court.open_time)}–{formatTime(court.close_time)}</dd>
          <dt>Hoạt động</dt>
          <dd>
            <button
              type="button"
              role="switch"
              className="switch"
              aria-checked={court.is_active ? "true" : "false"}
              aria-label={court.is_active ? "Đang hoạt động" : "Ngừng hoạt động"}
              tabIndex={-1}
              style={{ pointerEvents: "none" }}
            />
          </dd>
          <dt>Thuộc cơ sở</dt>
          <dd><Link to={`/owner/facilities/${facility.id}`}>{facility.name}</Link></dd>
        </dl>
      </section>
    </>
  );
}
