import { useEffect, useState } from "react";
import { Link, useNavigate, useOutletContext, useParams } from "react-router-dom";
import { Icon, Select } from "../../components/ui";
import { getCourt, updateCourt } from "../../services/courtService";
import { getFacility } from "../../services/facilityService";
import PhotoUploader from "../../components/PhotoUploader";
import { formatTime } from "../../utils/format";

const SPORTS = [
  { id: 1, label: "Cầu lông" },
  { id: 2, label: "Pickleball" },
  { id: 3, label: "Bóng đá mini" },
];
const SPORT_LABEL = Object.fromEntries(SPORTS.map((s) => [s.id, s.label]));

const ENVIRONMENTS = [
  ["INDOOR", "Trong nhà"],
  ["OUTDOOR", "Ngoài trời"],
];

const HOURS = Array.from({ length: 24 }, (_, h) => `${String(h).padStart(2, "0")}:00`);
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
const toHHmm = (t) => (t ? t.slice(0, 5) : "");

// Giờ chọn được: các giờ chẵn trong giờ cơ sở, cộng giờ đóng của cơ sở.
// Sân đang có giờ lẻ (VD 06:30) thì giữ giá trị đó để form không tự đổi giờ của sân.
function hourOptions(facility, current) {
  const open = toHHmm(facility.open_time);
  const close = toHHmm(facility.close_time);
  const list = HOURS.filter((h) => h >= open && h <= close);
  for (const extra of [open, close, current]) {
    if (extra && !list.includes(extra)) list.push(extra);
  }
  return list.sort();
}

export default function CourtEditPage() {
  const { courtId } = useParams();
  const { user } = useOutletContext();
  const navigate = useNavigate();

  const [court, setCourt] = useState(null);
  const [facility, setFacility] = useState(null);
  const [loadStatus, setLoadStatus] = useState("loading");
  const [loadError, setLoadError] = useState("");

  const [form, setForm] = useState(null);
  const [errors, setErrors] = useState({});
  const [apiError, setApiError] = useState("");
  const [saving, setSaving] = useState(false);
  const [photos, setPhotos] = useState([]);

  // ── Load ──
  useEffect(() => {
    let cancelled = false;
    setLoadStatus("loading");
    setLoadError("");

    getCourt(courtId)
      .then(async (res) => {
        if (cancelled) return;
        const c = res.data;
        const fRes = await getFacility(c.facility_id);
        if (cancelled) return;
        const f = fRes.data;
        if (f.owner_id !== user.id) {
          navigate("/owner/facilities", { replace: true });
          return;
        }
        setCourt(c);
        setFacility(f);
        setPhotos(c.photos ?? []);
        setForm({
          name: c.name,
          court_type: c.court_type ?? "",
          environment: c.environment,
          open_time: toHHmm(c.open_time),
          close_time: toHHmm(c.close_time),
          is_active: c.is_active,
        });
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

  // ── Validate ──
  const validate = (f) => {
    const errs = {};
    if (!f.name.trim()) errs.name = "Vui lòng nhập tên sân.";
    if (!f.environment) errs.environment = "Vui lòng chọn môi trường.";

    const openOk = TIME_RE.test(f.open_time);
    const closeOk = TIME_RE.test(f.close_time);
    if (!openOk) errs.open_time = "Vui lòng chọn giờ mở cửa.";
    if (!closeOk) errs.close_time = "Vui lòng chọn giờ đóng cửa.";

    if (openOk && closeOk) {
      if (f.open_time >= f.close_time) {
        errs.close_time = "Giờ đóng cửa phải sau giờ mở cửa.";
      } else {
        const facOpen = toHHmm(facility.open_time);
        const facClose = toHHmm(facility.close_time);
        if (f.open_time < facOpen || f.close_time > facClose) {
          errs.open_time = `Phải nằm trong giờ cơ sở: ${facOpen} – ${facClose}.`;
        }
      }
    }
    return errs;
  };

  // ── Submit ──
  const handleSubmit = async (e) => {
    e.preventDefault();
    const errs = validate(form);
    setErrors(errs);
    setApiError("");
    if (Object.keys(errs).length) return;

    setSaving(true);
    try {
      const res = await updateCourt(courtId, {
        name: form.name.trim(),
        court_type: form.court_type.trim() || "STANDARD",
        environment: form.environment,
        open_time: `${form.open_time}:00`,
        close_time: `${form.close_time}:00`,
        is_active: form.is_active,
      });
      // Sau khi lưu thành công → về trang chi tiết
      navigate(`/owner/facilities/${facility.id}`, { replace: true });
    } catch (err) {
      if (err.code === "VALIDATION_ERROR" && Array.isArray(err.details)) {
        const fieldErrs = {};
        const general = [];
        for (const { field, issue } of err.details) {
          if (["name", "court_type", "environment", "open_time", "close_time"].includes(field)) {
            fieldErrs[field] = issue;
          } else {
            general.push(issue.replace(/^Value error, /, ""));
          }
        }
        setErrors(fieldErrs);
        setApiError(general.join(" ") || err.message || "Dữ liệu không hợp lệ.");
      } else if (err.code === "CANNOT_UPDATE_COURT_SCHEDULE_ACTIVE_BOOKINGS") {
        setApiError("Không thể thay đổi giờ vì đang có lịch đặt cọc trong tương lai. Vui lòng liên hệ khách hàng dời lịch trước.");
      } else if (err.code === "CANNOT_DEACTIVATE_COURT_ACTIVE_BOOKINGS") {
        setApiError("Không thể tạm ngưng sân vì đang có lịch đặt cọc trong tương lai.");
      } else {
        setApiError(err.message || "Không cập nhật được sân. Vui lòng thử lại.");
      }
    } finally {
      setSaving(false);
    }
  };

  const set = (key) => (e) => {
    const value = e.target.type === "checkbox" ? e.target.checked : e.target.value;
    setForm((f) => ({ ...f, [key]: value }));
  };
  const setValue = (key, value) => setForm((f) => ({ ...f, [key]: value }));
  const fieldError = (key) => errors[key] && (
    <span className="field__err" role="alert">{errors[key]}</span>
  );

  // ── Render ──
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

  const backTo = `/owner/facilities/${facility.id}`;

  return (
    <form onSubmit={handleSubmit} noValidate>
      {/* ── Header ── */}
      <div className="page-head">
        <div>
          <Link className="small muted" to={backTo}>← {facility.name}</Link>
          <h1>Sửa {court.name}</h1>
        </div>
        <div className="row">
          <Link className="btn btn--ghost" to={backTo}>Hủy</Link>
          <button className="btn btn--primary" type="submit" disabled={saving}>
            {saving ? "Đang lưu…" : "Lưu sân"}
          </button>
        </div>
      </div>

      {/* ── Form ── */}
      <section className="card">
        {apiError && (
          <div className="notice notice--danger" role="alert" style={{ marginBottom: 16 }}>
            <Icon name="alert" size={16} />{apiError}
          </div>
        )}

        <div className="form-grid">
          <div className="field">
            <label htmlFor="court_name">Tên sân</label>
            <input
              id="court_name"
              className="input"
              value={form.name}
              onChange={set("name")}
              aria-invalid={!!errors.name}
            />
            {fieldError("name")}
          </div>

          <div className="field">
            <label htmlFor="court_sport">Môn</label>
            {/* API sửa sân không nhận sport_id nên chỉ hiển thị */}
            <input
              id="court_sport"
              className="input"
              value={SPORT_LABEL[court.sport_id] ?? `#${court.sport_id}`}
              disabled
            />
          </div>

          <div className="field">
            <label htmlFor="court_type">Mặt sân</label>
            <input
              id="court_type"
              className="input"
              placeholder="VD: STANDARD"
              value={form.court_type}
              onChange={set("court_type")}
              aria-invalid={!!errors.court_type}
            />
            {fieldError("court_type")}
          </div>

          <div className="field">
            <span className="label" id="court_env_label">Vị trí</span>
            <div className="seg" role="radiogroup" aria-labelledby="court_env_label">
              {ENVIRONMENTS.map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  role="radio"
                  aria-checked={form.environment === value}
                  className={form.environment === value ? "on" : ""}
                  onClick={() => setValue("environment", value)}
                >
                  {label}
                </button>
              ))}
            </div>
            {fieldError("environment")}
          </div>

          <div className="field">
            <label htmlFor="court_open">Mở</label>
            <Select
              id="court_open"
              className="select mono"
              value={form.open_time}
              onChange={set("open_time")}
              aria-invalid={!!errors.open_time}
            >
              {hourOptions(facility, form.open_time).map((h) => <option key={h} value={h}>{h}</option>)}
            </Select>
            {fieldError("open_time")}
          </div>

          <div className="field">
            <label htmlFor="court_close">Đóng</label>
            <Select
              id="court_close"
              className="select mono"
              value={form.close_time}
              onChange={set("close_time")}
              aria-invalid={!!errors.close_time}
            >
              {hourOptions(facility, form.close_time).map((h) => <option key={h} value={h}>{h}</option>)}
            </Select>
            {fieldError("close_time")}
          </div>

          <p className="field__hint full">
            Giờ sân phải nằm trong giờ cơ sở{" "}
            <span className="mono">{formatTime(facility.open_time)}–{formatTime(facility.close_time)}</span>.
          </p>

          <div className="full row" style={{ justifyContent: "space-between" }}>
            <div>
              <span className="label" id="is_active_label">Sân đang hoạt động</span>
              <p className="field__hint">Tắt để ẩn sân khỏi danh sách nhận lịch đặt mới.</p>
            </div>
            <button
              id="is_active"
              type="button"
              role="switch"
              className="switch"
              aria-labelledby="is_active_label"
              aria-checked={form.is_active ? "true" : "false"}
              onClick={() => setValue("is_active", !form.is_active)}
            />
          </div>
        </div>
      </section>

      {/* ── Ảnh sân con ── */}
      <section className="card" style={{ marginTop: 16 }}>
        <PhotoUploader
          kind="court"
          id={Number(courtId)}
          photos={photos}
          onAdded={(photo) => setPhotos((prev) => [...prev, photo])}
          onRemoved={(photoId) => setPhotos((prev) => prev.filter((p) => p.id !== photoId))}
        />
      </section>
    </form>
  );
}
