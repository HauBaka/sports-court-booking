import { useEffect, useState } from "react";
import { getAdminDashboard } from "../../services/adminService";
import { formatVnd } from "../../utils/format";
import { BOOKING_STATUS } from "../../components/ui/StatusBadge";
import Icon from "../../components/ui/Icon";

const LOADING = { status: "loading", data: null, error: "" };

// "2026-12-08" -> "08/12". Cắt chuỗi vì new Date() có thể lệch ngày theo múi giờ.
const dayLabel = (date) => `${date.slice(8, 10)}/${date.slice(5, 7)}`;

// Số gọn trên đầu cột: 239000 -> "239k", 2420000 -> "2,4tr"
const oneDigit = new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 1 });
const shortVnd = (n) => {
  if (n >= 1_000_000) return `${oneDigit.format(n / 1_000_000)}tr`;
  if (n >= 1_000) return `${oneDigit.format(n / 1_000)}k`;
  return String(n);
};

const formatAsOf = (iso) =>
  new Date(iso).toLocaleString("vi-VN", {
    timeZone: "Asia/Ho_Chi_Minh",
    dateStyle: "short",
    timeStyle: "short",
  });

function Stat({ label, value, foot, accent = false }) {
  return (
    <div className={"stat" + (accent ? " stat--accent" : "")}>
      <div className="stat__label">{label}</div>
      <div className="stat__value">{value}</div>
      <div className="stat__foot">{foot}</div>
    </div>
  );
}

function DailyChart({ days }) {
  // API luôn trả đủ 7 ngày nên phải xét số giao dịch, không xét độ dài mảng
  if (days.every((d) => d.transaction_count === 0)) {
    return <p className="muted small">Chưa có giao dịch nào trong 7 ngày qua.</p>;
  }
  const max = Math.max(...days.map((d) => d.total_amount), 1);
  return (
    <ul className="daychart" aria-label="Khối lượng giao dịch 7 ngày">
      {days.map((d) => (
        <li key={d.date} title={`${dayLabel(d.date)}: ${d.transaction_count} giao dịch, ${formatVnd(d.total_amount)}`}>
          <span className="mono">{shortVnd(d.total_amount)}</span>
          <span className="daychart__track" aria-hidden="true">
            <i style={{ height: `${(d.total_amount / max) * 100}%` }} />
          </span>
          <span>{dayLabel(d.date)}</span>
          <span className="muted">{d.transaction_count} GD</span>
        </li>
      ))}
    </ul>
  );
}

function DashboardSkeleton() {
  return (
    <div role="status" aria-label="Đang tải số liệu">
      <div className="grid-4">
        {[1, 2, 3, 4].map((i) => (
          <div key={i} className="stat">
            <div className="skel" style={{ width: "60%", height: 12 }} />
            <div className="skel" style={{ width: "80%", height: 30, marginTop: 14 }} />
          </div>
        ))}
      </div>
      <div className="adash">
        <div className="card"><div className="skel" style={{ height: 240 }} /></div>
        <div className="card"><div className="skel" style={{ height: 240 }} /></div>
      </div>
    </div>
  );
}

export default function AdminDashboardPage() {
  const [state, setState] = useState(LOADING);
  const [reload, setReload] = useState(0);

  useEffect(() => {
    let cancelled = false;
    getAdminDashboard()
      .then((res) => {
        if (!cancelled) setState({ status: "ready", data: res.data, error: "" });
      })
      .catch((err) => {
        if (!cancelled)
          setState({ status: "error", data: null, error: err.message || "Không tải được số liệu." });
      });
    return () => { cancelled = true; };
  }, [reload]);

  const retry = () => {
    setState(LOADING);
    setReload((k) => k + 1);
  };

  const { status, data, error } = state;

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Tổng quan hệ thống</h1>
          {data && <p className="small">Số liệu lúc {formatAsOf(data.as_of)}</p>}
        </div>
      </div>

      {status === "loading" && <DashboardSkeleton />}

      {status === "error" && (
        <div className="notice notice--danger" role="alert">
          <Icon name="alert" size={16} />{error}
          <button type="button" className="btn btn--sm btn--ghost" style={{ marginLeft: "auto" }} onClick={retry}>
            Thử lại
          </button>
        </div>
      )}

      {status === "ready" && (
        <>
          <div className="grid-4">
            {/* Không cộng 3 vai trò thành tổng: một tài khoản có thể có nhiều vai trò */}
            <Stat
              label="Khách hàng"
              value={data.users_by_role.customer}
              foot={`${data.users_by_role.owner} chủ sân · ${data.users_by_role.admin} admin`}
            />
            <Stat label="Cơ sở" value={data.facility_count} foot="Toàn hệ thống" />
            <Stat
              label="Cọc đang giữ ở ví hệ thống"
              value={formatVnd(data.held_deposit_amount)}
              foot="Chờ hủy hoặc kết toán"
              accent
            />
            <Stat label="Tổng tiền Admin đã cấp" value={formatVnd(data.total_topup_amount)} foot="Từ trước đến nay" />
          </div>

          <div className="adash">
            <section className="card">
              <div className="card__head">
                <div>
                  <h2>Khối lượng giao dịch 7 ngày</h2>
                  <p>Tổng tiền (VNĐ) của mọi loại giao dịch ví, không phải doanh thu.</p>
                </div>
              </div>
              <DailyChart days={data.daily_transactions} />
            </section>

            <section className="card">
              <div className="card__head"><h2>Đơn theo trạng thái</h2></div>
              {Object.entries(BOOKING_STATUS).map(([key, { label }]) => (
                <div key={key} className="bill-row">
                  <span>{label}</span>
                  <b className="mono">{data.bookings_by_status[key] ?? 0}</b>
                </div>
              ))}
            </section>
          </div>
        </>
      )}
    </>
  );
}
