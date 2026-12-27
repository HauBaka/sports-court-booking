import { useEffect, useLayoutEffect, useState } from "react";
import { Link, useNavigate, useOutletContext, useParams } from "react-router-dom";
import { Icon, Select } from "../../components/ui";
import { getCourt, getCourtSlots, updateCourt, updateSlotPrices } from "../../services/courtService";
import { getFacility } from "../../services/facilityService";
import PhotoUploader from "../../components/PhotoUploader";
import { formatTime, formatVnd } from "../../utils/format";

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

// Ngày hôm nay theo giờ VN, dạng YYYY-MM-DD (en-CA cho ra đúng định dạng này).
const todayVN = () =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Ho_Chi_Minh" }).format(new Date());

// Trần giá cơ sở, khớp MAX_COURT_BASE_PRICE ở BE (spec 2.15).
const MAX_BASE_PRICE = 10_000_000;
const MSG_NEGATIVE = "Giá không được âm.";
const MSG_TOO_HIGH = `Giá tối đa ${formatVnd(MAX_BASE_PRICE)}.`;

// Hỏi trước khi rời trang (Lưu sân hoặc bấm bất kỳ link nào) khi bảng giá còn giá chưa lưu.
const CONFIRM_LEAVE_PRICES =
  "Bảng giá theo khung giờ còn thay đổi chưa lưu. Rời trang sẽ bỏ các giá này. Tiếp tục?";

// Chủ sân hay gõ "100.000" hoặc "100,000": bỏ dấu ngăn nghìn. Chỉ bỏ khi đúng nhóm 3 chữ số,
// để số lẻ như "100.5" vẫn bị báo lỗi.
function normalizePrice(raw) {
  const v = String(raw).trim();
  return /^\d{1,3}([.,]\d{3})+$/.test(v) ? v.replace(/[.,]/g, "") : v;
}

const isPriceChanged = (r) => normalizePrice(r.input) !== String(r.current);

function validatePrice(raw) {
  const v = normalizePrice(raw);
  if (!v) return "Vui lòng nhập giá.";
  if (!/^-?\d+$/.test(v)) return "Giá phải là số nguyên.";
  if (Number(v) < 0) return MSG_NEGATIVE;
  if (Number(v) > MAX_BASE_PRICE) return MSG_TOO_HIGH;
  return "";
}

// Lỗi Pydantic về giá là tiếng Anh, đổi sang câu dễ hiểu.
function priceIssue(issue) {
  if (/greater than or equal/i.test(issue)) return MSG_NEGATIVE;
  if (/less than or equal/i.test(issue)) return MSG_TOO_HIGH;
  if (/integer/i.test(issue)) return "Giá phải là số nguyên.";
  return issue;
}

// 422 VALIDATION_ERROR: details[].field là "<chỉ số trong mảng đã gửi>.<base_price|time_slot_id>".
function mapPriceErrors(err, sent) {
  const byId = {};
  const general = [];
  for (const d of Array.isArray(err.details) ? err.details : []) {
    const issue = (d.issue ?? "").replace(/^Value error, /, "");
    const [, idx, key] = /^(\d+)\.(\w+)/.exec(d.field ?? "") ?? [];
    const id = idx != null ? sent[Number(idx)]?.time_slot_id : undefined;
    if (id != null && issue) byId[id] = key === "base_price" ? priceIssue(issue) : issue;
    else if (issue) general.push(issue);
  }
  return { byId, general: general.join(" ") };
}

// ── Bảng giá theo khung giờ (SCB-346) ──
// onDirtyChange(true/false): báo cho trang cha khi bảng còn giá nhập mà chưa lưu.
function SlotPriceSection({ courtId, active = true, onDirtyChange }) {
  const [rows, setRows] = useState([]);
  const [status, setStatus] = useState("loading");
  const [errors, setErrors] = useState({});
  const [notice, setNotice] = useState(null); // { kind: "ok" | "danger" | "warn", text }
  const [saving, setSaving] = useState(false);

  const dirty = rows.some(isPriceChanged);
  // Layout effect để trang cha biết ngay trong lần render này, tránh bấm "Lưu sân" kịp trước khi cờ cập nhật.
  useLayoutEffect(() => {
    onDirtyChange?.(dirty);
  }, [dirty, onDirtyChange]);

  useEffect(() => {
    // Sân tạm ngưng thì BE không trả khung giờ, gọi API chỉ ra lỗi 404.
    if (!active) {
      setRows([]);
      setStatus("inactive");
      return;
    }
    let cancelled = false;
    setStatus("loading");
    getCourtSlots(courtId, todayVN())
      .then((res) => {
        if (cancelled) return;
        setRows(
          (res.data?.slots ?? []).map((s) => ({
            time_slot_id: s.time_slot_id,
            start_time: formatTime(s.start_time),
            end_time: formatTime(s.end_time),
            current: s.base_price,
            input: String(s.base_price),
          }))
        );
        setStatus("ready");
      })
      .catch(() => {
        if (!cancelled) setStatus("error");
      });
    return () => { cancelled = true; };
  }, [courtId, active]);

  const setInput = (id, value) => {
    setRows((rs) => rs.map((r) => (r.time_slot_id === id ? { ...r, input: value } : r)));
    setErrors((e) => {
      if (!e[id]) return e;
      const { [id]: _removed, ...rest } = e;
      return rest;
    });
  };

  const handleSave = async (e) => {
    e.preventDefault();
    setNotice(null);

    const changed = rows.filter(isPriceChanged);
    const errs = {};
    for (const r of changed) {
      const msg = validatePrice(r.input);
      if (msg) errs[r.time_slot_id] = msg;
    }
    setErrors(errs);
    if (Object.keys(errs).length) return;
    if (!changed.length) {
      setNotice({ kind: "warn", text: "Chưa có khung giờ nào đổi giá." });
      return;
    }

    const sent = changed.map((r) => ({ time_slot_id: r.time_slot_id, base_price: Number(normalizePrice(r.input)) }));
    setSaving(true);
    try {
      const res = await updateSlotPrices(courtId, sent);
      // data.slots là các giá BE vừa lưu; thiếu thì dùng giá đã gửi.
      const savedList = res?.data?.slots ?? sent;
      const saved = Object.fromEntries(savedList.map((p) => [p.time_slot_id, p.base_price]));
      setRows((rs) =>
        rs.map((r) =>
          r.time_slot_id in saved
            ? { ...r, current: saved[r.time_slot_id], input: String(saved[r.time_slot_id]) }
            : r
        )
      );
      setNotice({ kind: "ok", text: `Đã lưu giá mới cho ${savedList.length} khung giờ.` });
    } catch (err) {
      const { byId, general } = mapPriceErrors(err, sent);
      setErrors(byId);
      if (general || !Object.keys(byId).length) {
        setNotice({ kind: "danger", text: general || err.message || "Không lưu được bảng giá. Vui lòng thử lại." });
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={handleSave} noValidate>
      <section className="card" style={{ marginTop: 16 }} aria-labelledby="slot_price_title">
        <div className="card__head">
          <div>
            <h2 id="slot_price_title">Bảng giá theo khung giờ</h2>
            <p>Giá cơ sở của từng khung, chưa tính hệ số cao điểm, cuối tuần, ngày lễ.</p>
          </div>
          <div className="row">
            {dirty && !saving && (
              <span className="small" role="status" style={{ color: "var(--warn)" }}>Có giá chưa lưu</span>
            )}
            <button className="btn btn--primary" type="submit" disabled={saving || status !== "ready"}>
              {saving ? "Đang lưu…" : "Lưu bảng giá"}
            </button>
          </div>
        </div>

        <div className="notice" style={{ marginBottom: 16 }}>
          <Icon name="info" size={16} />
          Giá mới chỉ áp dụng cho lượt đặt sau khi lưu. Các đơn đã đặt vẫn giữ giá cũ.
        </div>

        {notice && (
          <div
            className={`notice notice--${notice.kind}`}
            role={notice.kind === "ok" ? "status" : "alert"}
            style={{ marginBottom: 16 }}
          >
            <Icon name={notice.kind === "ok" ? "check" : "alert"} size={16} />{notice.text}
          </div>
        )}

        {status === "loading" && <div className="skel" style={{ height: 120 }} aria-busy="true" />}
        {status === "inactive" && (
          <div className="notice notice--warn" role="status">
            <Icon name="info" size={16} />Bật lại sân để sửa giá.
          </div>
        )}
        {status === "error" && (
          <div className="notice notice--danger" role="alert">
            <Icon name="alert" size={16} />Không tải được bảng giá theo khung giờ.
          </div>
        )}
        {status === "ready" && rows.length === 0 && (
          <p className="muted">Sân chưa có khung giờ nào.</p>
        )}
        {status === "ready" && rows.length > 0 && (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th scope="col">Khung giờ</th>
                  <th scope="col" className="r">Giá hiện tại</th>
                  <th scope="col">Giá mới (VNĐ)</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => {
                  const range = `${r.start_time}–${r.end_time}`;
                  const err = errors[r.time_slot_id];
                  const errId = `slot_price_err_${r.time_slot_id}`;
                  return (
                    <tr key={r.time_slot_id}>
                      <td className="mono">{range}</td>
                      <td className="mono r">{formatVnd(r.current)}</td>
                      <td>
                        <input
                          className="input mono"
                          // text thay vì number: cuộn chuột trên ô number sẽ đổi giá ngoài ý muốn
                          type="text"
                          inputMode="numeric"
                          aria-label={`Giá mới ${range}`}
                          aria-invalid={!!err}
                          aria-describedby={err ? errId : undefined}
                          value={r.input}
                          onChange={(e) => setInput(r.time_slot_id, e.target.value)}
                        />
                        {err && <span id={errId} className="field__err" role="alert">{err}</span>}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </form>
  );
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
  const [pricesDirty, setPricesDirty] = useState(false);

  // Đóng tab hoặc tải lại khi bảng giá chưa lưu: trình duyệt tự hiện hộp hỏi rời trang.
  useEffect(() => {
    if (!pricesDirty) return;
    const onBeforeUnload = (e) => {
      e.preventDefault();
      e.returnValue = ""; // Chrome cũ cần returnValue
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [pricesDirty]);
    // Bấm link bất kỳ (sidebar, menu trên, menu tài khoản, Hủy, ← cơ sở) khi bảng giá chưa lưu thì hỏi trước.
  // App dùng BrowserRouter nên không có useBlocker: bắt click ở document, pha capture.
  useEffect(() => {
    if (!pricesDirty) return;
    const onClick = (e) => {
      const a = e.target.closest?.("a[href]");
      if (!a || e.defaultPrevented) return;
      // Mở tab mới hoặc tải file thì trang này vẫn còn, giá không mất, không cần hỏi.
      if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      if (a.target === "_blank" || a.hasAttribute("download")) return;
      if (!window.confirm(CONFIRM_LEAVE_PRICES)) {
        e.preventDefault();
        e.stopPropagation();
      }
    };
    document.addEventListener("click", onClick, true);
    return () => document.removeEventListener("click", onClick, true);
  }, [pricesDirty]);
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

    // Lưu sân xong sẽ chuyển trang, giá đang nhập ở bảng giá sẽ mất.
    if (
      pricesDirty &&
      !window.confirm(CONFIRM_LEAVE_PRICES)
    ) {
      return;
    }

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
  // Rời trang bằng link "Hủy" hoặc "← cơ sở" khi bảng giá chưa lưu thì hỏi trước.


  return (
    <>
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
          onChange={setPhotos}
        />
      </section>
    </form>

    {/* Form riêng: lưu giá không chuyển trang như nút "Lưu sân" */}
    <SlotPriceSection courtId={court.id} active={court.is_active} onDirtyChange={setPricesDirty} />
    </>
  );
}
