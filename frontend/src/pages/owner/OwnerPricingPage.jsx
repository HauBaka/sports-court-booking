import { useEffect, useState } from "react";
import { useOutletContext } from "react-router-dom";
import { listMyFacilities } from "../../services/facilityService";
import { getHolidays, getPricingRules, savePricingRules } from "../../services/pricingService";
import Icon from "../../components/ui/Icon";
import Select from "../../components/ui/Select";

/* ── Constants ─────────────────────────────────────────────────── */
const RULE_TYPES = [
  { value: "PEAK_HOUR", label: "Giờ cao điểm" },
  { value: "WEEKEND",   label: "Cuối tuần" },
  { value: "HOLIDAY",   label: "Ngày lễ" },
];
/* isoweekday: 1=Thứ Hai … 6=Thứ Bảy, 7=Chủ Nhật — khớp với Python isoweekday().
   Mỗi rule WEEKEND áp cho đúng một thứ; seed dùng 6 và 7 thành hai rule riêng. */
const DAY_OPTIONS = [
  { value: 1, label: "Thứ Hai" },
  { value: 2, label: "Thứ Ba" },
  { value: 3, label: "Thứ Tư" },
  { value: 4, label: "Thứ Năm" },
  { value: 5, label: "Thứ Sáu" },
  { value: 6, label: "Thứ Bảy" },
  { value: 7, label: "Chủ Nhật" },
];
const FIELD_LABELS = {
  name:        "tên quy tắc",
  multiplier:  "hệ số",
  start_time:  "giờ bắt đầu",
  end_time:    "giờ kết thúc",
  day_of_week: "thứ áp dụng",
  holiday_id:  "ngày lễ áp dụng",
};
const MULT_MIN  = 1.20;
const MULT_MAX  = 1.50;
const MULT_STEP = 0.05;
const TIME_OPTIONS = Array.from({length:24}, (_,h) => `${String(h).padStart(2,"0")}:00`);

let _key = 0;
const nextKey = () => ++_key;

function emptyRule() {
  return { _key: nextKey(), name:"", rule_type:"PEAK_HOUR",
           multiplier:1.30, start_time:"17:00", end_time:"20:00",
           day_of_week:"", holiday_id:"" };
}

function rulesFromApi(arr) {
  return (arr ?? []).map((r) => ({
    _key: nextKey(),
    name:        r.name,
    rule_type:   r.rule_type,
    multiplier:  r.multiplier,
    start_time:  r.start_time ? r.start_time.slice(0,5) : "17:00",
    end_time:    r.end_time   ? r.end_time.slice(0,5)   : "20:00",
    day_of_week: r.day_of_week != null ? String(r.day_of_week) : "",
    holiday_id:  r.holiday_id  != null ? String(r.holiday_id)  : "",
  }));
}

/* Format multiplier "×1,30\n+30%" */
function fmtMult(m) {
  return `×${m.toFixed(2).replace(".",",")}`;
}
function fmtPct(m) {
  return `+${Math.round((m-1)*100)}%`;
}

/* Đổi lỗi 422 từ backend (err.details có field dạng "rules.0.day_of_week")
   thành câu chỉ ra quy tắc nào sai trường gì, để chủ sân biết cách sửa. */
function apiErrorMessage(err) {
  const base = err?.message || "Không lưu được.";
  const details = err?.details;
  if (!Array.isArray(details) || details.length === 0) return base;
  const lines = details.map((d) => {
    const m = /^rules\.(\d+)(?:\.(\w+))?$/.exec(d.field ?? "");
    if (!m) return `${d.field ?? "dữ liệu"}: ${d.issue}`;
    const ruleNo = Number(m[1]) + 1;
    const field  = m[2] ? FIELD_LABELS[m[2]] ?? m[2] : "nội dung quy tắc";
    const issue  = String(d.issue ?? "").replace(/^Value error,\s*/i, "");
    return `Quy tắc ${ruleNo} (${field}): ${issue}`;
  });
  return `${base} ${lines.join(" ")}`;
}

export default function OwnerPricingPage() {
  const { user } = useOutletContext();

  /* Cơ sở */
  const [facilities, setFacilities] = useState([]);
  const [facId,      setFacId]      = useState(null);

  /* Rules */
  const [rules,       setRules]       = useState([]);
  const [holidays,    setHolidays]    = useState([]);
  const [loading,     setLoading]     = useState(true);
  const [saving,      setSaving]      = useState(false);
  const [savedMsg,    setSavedMsg]    = useState("");
  const [apiErr,      setApiErr]      = useState("");
  /* Lỗi theo từng dòng: { [_key]: { day_of_week: "...", holiday_id: "...", end_time: "..." } } */
  const [ruleErrs,    setRuleErrs]    = useState({});
  const [loadErr,     setLoadErr]     = useState("");
  const [loadedFacId, setLoadedFacId] = useState(null); // rules hiện tại thuộc cơ sở nào
  const [reloadKey,   setReloadKey]   = useState(0);    // tăng lên để bấm "Thử lại"
  const [holidayErr,  setHolidayErr]  = useState("");

  /* Chỉ cho lưu khi rules đã tải xong và đúng là của cơ sở đang chọn */
  const canSave = !loading && !loadErr && loadedFacId === facId;
  /* Banner validate: derive trực tiếp từ ruleErrs, không cần state riêng */
  const ruleErrCount = Object.keys(ruleErrs).length;
  const validateBanner = ruleErrCount > 0
    ? `Còn ${ruleErrCount} quy tắc chưa hợp lệ. Hãy sửa các mục được tô đỏ bên dưới.`
    : "";

  /* Load danh sách cơ sở */
  useEffect(() => {
    listMyFacilities(user.id)
      .then((items) => {
        setFacilities(items);
        if (items.length) setFacId(items[0].id);
      })
      .catch(() => {});
    getHolidays()
      .then((r) => setHolidays(r.data ?? []))
      .catch(() => setHolidayErr("Không tải được danh sách ngày lễ. Quy tắc ngày lễ có thể chưa chọn được, vui lòng tải lại trang."));   
  }, [user.id]);

  /* Load rules khi đổi cơ sở */
  useEffect(() => {
    if (!facId) return;
    let ignore = false;

    setRuleErrs({}); setApiErr(""); setSavedMsg(""); setLoadErr("");
    setRules([]); setLoadedFacId(null);
    setLoading(true);

    getPricingRules(facId)
      .then((rRes) => {
        if (ignore) return;
        setRules(rulesFromApi(rRes.data?.rules));
        setLoadedFacId(facId);
      })
      .catch(() => {
        if (!ignore) setLoadErr("Không tải được bảng giá của cơ sở này. Vui lòng thử lại.");
      })
      .finally(() => {
        if (!ignore) setLoading(false);
      });

    return () => { ignore = true; };
  }, [facId, reloadKey]);

  /* Cập nhật field và xóa hết lỗi của dòng đó.
     Đổi loại hoặc đổi thứ thì đặt name: "" để handleSave sinh lại tên phù hợp. */
  const updField = (key, field, val) => {
    const resetName = ["rule_type", "day_of_week", "holiday_id", "start_time", "end_time"].includes(field);
    setRules((prev) => prev.map((r) =>
      r._key === key ? { ...r, [field]: val, ...(resetName ? { name: "" } : {}) } : r
    ));
    setRuleErrs(({ [key]: _, ...rest }) => rest);
  };

  const adjMult = (key, delta) =>
    setRules((prev) => prev.map((r) => {
      if (r._key !== key) return r;
      const v = Math.round((Number(r.multiplier) + delta) * 100) / 100;
      return { ...r, multiplier: Math.min(MULT_MAX, Math.max(MULT_MIN, v)) };
    }));

  const validateRules = () => {
    const errs = {};
    rules.forEach((r) => {
      const e = {};
      if (r.rule_type === "WEEKEND" && !r.day_of_week)
        e.day_of_week = "Vui lòng chọn thứ áp dụng.";
      if (r.rule_type === "HOLIDAY" && !r.holiday_id)
        e.holiday_id = "Vui lòng chọn ngày lễ áp dụng.";
      if (r.rule_type === "PEAK_HOUR" && r.start_time >= r.end_time)
        e.end_time = "Giờ kết thúc phải sau giờ bắt đầu.";
      if (Object.keys(e).length) errs[r._key] = e;
    });
    return errs;
  };

  const handleSave = async (e) => {
    e.preventDefault();
    if (!canSave) return;
    setSaving(true); setApiErr(""); setSavedMsg("");

    const errs = validateRules();
    if (Object.keys(errs).length) {
      setRuleErrs(errs);
      setSaving(false);
      return;
    }
    setRuleErrs({});

    try {
      const payload = rules.map((r) => ({
        name:        r.name.trim() || (RULE_TYPES.find((t) => t.value===r.rule_type)?.label ?? r.rule_type),
        rule_type:   r.rule_type,
        multiplier:  Number(r.multiplier),
        start_time:  r.rule_type==="PEAK_HOUR" ? `${r.start_time}:00` : null,
        end_time:    r.rule_type==="PEAK_HOUR" ? `${r.end_time}:00`   : null,
        day_of_week: r.rule_type==="WEEKEND"   ? Number(r.day_of_week) : null,
        holiday_id:  r.rule_type==="HOLIDAY"   ? Number(r.holiday_id)  : null,
      }));
      await savePricingRules(facId, payload);
      setSavedMsg("Đã lưu bảng giá.");
    } catch (err) {
      setApiErr(apiErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={handleSave} noValidate>
      <div className="page-head">
        <h1>Bảng giá và hệ số</h1>
        <div className="row" style={{ "--gap":"10px" }}>
          {/* Dropdown chọn cơ sở */}
          <Select className="select" style={{ width:240 }}
            value={facId ?? ""} onChange={(e) => setFacId(Number(e.target.value))}>
            {facilities.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
          </Select>
          <button className="btn btn--primary" type="submit" disabled={saving || !canSave}>
            {saving ? "Đang lưu…" : "Lưu bảng giá"}
          </button>
        </div>
      </div>

      {savedMsg && <div className="notice notice--ok" style={{ marginBottom:16, flex:"none" }}><Icon name="check" size={16} />{savedMsg}</div>}
      {(validateBanner || apiErr) && <div className="notice notice--danger" style={{ marginBottom:16, flex:"none" }}><Icon name="alert" size={16} />{validateBanner || apiErr}</div>}
      {holidayErr && <div className="notice notice--warn" style={{ marginBottom:16, flex:"none" }}><Icon name="alert" size={16} />{holidayErr}</div>}

      {loading ? (
        <div className="skel" style={{ height:200, borderRadius:16 }} />
      ) : loadErr ? (
        <div className="notice notice--danger" role="alert" style={{ maxWidth:640, flex:"none" }}>
          <Icon name="alert" size={16} />{loadErr}
          <button type="button" className="btn btn--sm" style={{ marginLeft:"auto" }}
            onClick={() => setReloadKey((k) => k + 1)}>
            Thử lại
          </button>
        </div>
      ) : (
        <section className="card" style={{ maxWidth: 640 }}>
          <div className="card__head">
            <h2>Quy tắc hệ số</h2>
            <button type="button" className="btn btn--sm"
              onClick={() => setRules((p) => [...p, emptyRule()])}>
              <Icon name="plus" size={14} />Thêm quy tắc
            </button>
          </div>

          {rules.length === 0 && (
            <p className="muted small">Chưa có quy tắc. Thêm để áp hệ số giá.</p>
          )}

          <ul className="rules">
            {rules.map((r) => {
              const err = ruleErrs[r._key] ?? {};
              return (
                <li key={r._key} className="rule">
                  <Select className="select select--sm" value={r.rule_type}
                    onChange={(e) => updField(r._key, "rule_type", e.target.value)}>
                    {RULE_TYPES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
                  </Select>

                  <div className="rule__when">
                    {r.rule_type === "PEAK_HOUR" && (
                      <>
                        <Select className="select select--sm mono" style={{ width:88 }}
                          aria-invalid={!!err.end_time}
                          value={r.start_time}
                          onChange={(e) => updField(r._key, "start_time", e.target.value)}>
                          {TIME_OPTIONS.map((h) => <option key={h} value={h}>{h}</option>)}
                        </Select>
                        <span className="muted">–</span>
                        <Select className="select select--sm mono" style={{ width:88 }}
                          aria-invalid={!!err.end_time}
                          value={r.end_time}
                          onChange={(e) => updField(r._key, "end_time", e.target.value)}>
                          {TIME_OPTIONS.map((h) => <option key={h} value={h}>{h}</option>)}
                        </Select>
                      </>
                    )}
                    {r.rule_type === "WEEKEND" && (
                      <Select className="select select--sm" style={{ width:150 }}
                        aria-invalid={!!err.day_of_week}
                        value={r.day_of_week}
                        onChange={(e) => updField(r._key, "day_of_week", e.target.value)}>
                        <option value="">-- Chọn thứ --</option>
                        {DAY_OPTIONS.map((d) => <option key={d.value} value={d.value}>{d.label}</option>)}
                      </Select>
                    )}
                    {r.rule_type === "HOLIDAY" && (
                      <Select className="select select--sm" style={{ width:220 }}
                        aria-invalid={!!err.holiday_id}
                        value={r.holiday_id}
                        onChange={(e) => updField(r._key, "holiday_id", e.target.value)}>
                        <option value="">-- Chọn ngày lễ --</option>
                        {holidays.map((h) => (
                          <option key={h.id} value={h.id}>{h.name} ({h.holiday_date})</option>
                        ))}
                      </Select>
                    )}
                    {(err.day_of_week || err.holiday_id || err.end_time) && (
                      <span className="field__err" role="alert" style={{ flexBasis:"100%" }}>
                        {err.day_of_week || err.holiday_id || err.end_time}
                      </span>
                    )}
                  </div>

                  <span className="mstep" role="group" aria-label="Hệ số">
                    <button type="button" disabled={Number(r.multiplier) <= MULT_MIN}
                      onClick={() => adjMult(r._key, -MULT_STEP)} aria-label="Giảm hệ số">−</button>
                    <output className="mono">
                      {fmtMult(Number(r.multiplier))}
                      <small>{fmtPct(Number(r.multiplier))}</small>
                    </output>
                    <button type="button" disabled={Number(r.multiplier) >= MULT_MAX}
                      onClick={() => adjMult(r._key, +MULT_STEP)} aria-label="Tăng hệ số">+</button>
                  </span>

                  <button type="button" className="icon-btn"
                    onClick={() => {
                      setRules((p) => p.filter((x) => x._key !== r._key));
                      setRuleErrs(({ [r._key]: _, ...rest }) => rest);
                    }}
                    aria-label="Xóa quy tắc">
                    <Icon name="trash" size={16} />
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      )}
    </form>
  );
}
