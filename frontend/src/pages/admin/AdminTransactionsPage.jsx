import { useEffect, useState } from "react";
import { getAdminTransactions, searchUsers } from "../../services/adminService";
import { formatVnd } from "../../utils/format";
import { TX_TYPE_LABEL } from "../../utils/wallet";
import Icon from "../../components/ui/Icon";
import Pager from "../../components/ui/Pager";
import Select from "../../components/ui/Select";

const LIMIT = 10;
const INITIAL = { user: null, type: "", fromDate: "", toDate: "", page: 1 };

const formatTime = (iso) =>
  new Date(iso).toLocaleString("vi-VN", {
    timeZone: "Asia/Ho_Chi_Minh",
    day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit",
  });

// DEPOSIT ghi theo ví nguồn (tiền ra), các loại còn lại ghi theo ví đích (tiền vào)
const signedVnd = (tx) => `${tx.type === "DEPOSIT" ? "−" : "+"}${formatVnd(tx.amount)}`;

const noteOf = (tx) => {
  if (tx.related_booking_id) return `Đơn #${tx.related_booking_id}`;
  return tx.type === "TOPUP" ? "Quản trị viên" : "—";
};

/* Ô lọc người dùng: gõ tên → gọi searchUsers → chọn 1 người để lấy id */
function UserFilter({ user, onChange }) {
  const [keyword, setKeyword] = useState("");
  const [found, setFound] = useState(null); // null = chưa tìm
  const [error, setError] = useState("");

  const onSearch = async (e) => {
    e.preventDefault();
    if (!keyword.trim()) return;
    setError("");
    try {
      const res = await searchUsers({ search: keyword.trim(), limit: 5 });
      setFound(res.data ?? []);
    } catch (err) {
      setFound(null);
      setError(err.message || "Không tìm được người dùng.");
    }
  };

  const pick = (u) => {
    onChange(u);
    setFound(null);
    setKeyword("");
  };

  if (user) {
    return (
      <div className="field">
        <span className="label">Người dùng</span>
        <button type="button" className="chip on" onClick={() => onChange(null)} aria-label={`Bỏ lọc ${user.name}`}>
          {user.name} <Icon name="x" size={14} />
        </button>
      </div>
    );
  }

  return (
    <form className="field" role="search" onSubmit={onSearch}>
      <label htmlFor="tx-user">Người dùng</label>
      <div className="input-group">
        <input id="tx-user" className="input" placeholder="Tên, email hoặc SĐT"
          value={keyword} onChange={(e) => setKeyword(e.target.value)} />
        <button type="submit" className="icon-btn" aria-label="Tìm người dùng"><Icon name="search" size={16} /></button>
      </div>
      {error && <span className="field__err" role="alert">{error}</span>}
      {found?.length === 0 && <span className="field__hint">Không tìm thấy người dùng.</span>}
      {found?.map((u) => (
        <button key={u.id} type="button" className="chip" onClick={() => pick(u)}>{u.name} · {u.email}</button>
      ))}
    </form>
  );
}

export default function AdminTransactionsPage() {
  const [query, setQuery] = useState(INITIAL);
  const [list, setList] = useState({ status: "loading", items: [], meta: null, error: "" });

  const { user, type, fromDate, toDate, page } = query;
  const badRange = Boolean(fromDate && toDate && fromDate > toDate);

  // Đổi bộ lọc thì về trang 1; chỉ đổi trang thì truyền { page }
  const update = (patch) => {
    setQuery((q) => ({ ...q, page: 1, ...patch }));
    setList((s) => ({ ...s, status: "loading" }));
  };

  useEffect(() => {
    if (badRange) return;
    let cancelled = false;
    getAdminTransactions({ userId: user?.id, type, fromDate, toDate, page, limit: LIMIT })
      .then((res) => {
        if (!cancelled) setList({ status: "ready", items: res.data ?? [], meta: res.meta, error: "" });
      })
      .catch((err) => {
        if (!cancelled)
          setList({ status: "error", items: [], meta: null, error: err.message || "Không tải được giao dịch." });
      });
    return () => { cancelled = true; };
  }, [query]); // eslint-disable-line react-hooks/exhaustive-deps

  const { status, items, meta, error } = list;

  return (
    <>
      <div className="page-head"><div><h1>Danh sách giao dịch</h1></div></div>

      <div className="txf">
        <UserFilter user={user} onChange={(u) => update({ user: u })} />
        <div className="field">
          <span className="label">Loại giao dịch</span>
          <Select aria-label="Loại giao dịch" value={type} onChange={(e) => update({ type: e.target.value })}>
            <option value="">Tất cả</option>
            {Object.entries(TX_TYPE_LABEL).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </Select>
        </div>
        <div className="field">
          <label htmlFor="tx-from">Từ ngày</label>
          <input id="tx-from" type="date" className="input" value={fromDate} aria-invalid={badRange}
            onChange={(e) => update({ fromDate: e.target.value })} />
        </div>
        <div className="field">
          <label htmlFor="tx-to">Đến ngày</label>
          <input id="tx-to" type="date" className="input" value={toDate} aria-invalid={badRange}
            onChange={(e) => update({ toDate: e.target.value })} />
        </div>
      </div>

      {badRange && <p className="notice notice--danger" role="alert">Từ ngày không được sau Đến ngày.</p>}
      {!badRange && status === "loading" && <p role="status">Đang tải giao dịch…</p>}
      {!badRange && status === "error" && (
        <div className="notice notice--danger" role="alert">
          <Icon name="alert" size={16} />{error}
          <button type="button" className="btn btn--sm btn--ghost" style={{ marginLeft: "auto" }}
            onClick={() => update({ page })}>Thử lại</button>
        </div>
      )}
      {!badRange && status === "ready" && items.length === 0 && (
        <p className="empty">Không có giao dịch nào phù hợp.</p>
      )}
      {!badRange && status === "ready" && items.length > 0 && (
        <>
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr><th>Thời gian</th><th>Người dùng</th><th>Loại</th><th className="r">Số tiền</th><th className="r">Số dư sau</th><th>Ghi chú</th></tr>
              </thead>
              <tbody>
                {items.map((tx) => (
                  <tr key={tx.id}>
                    <td className="mono">{formatTime(tx.created_at)}</td>
                    <td>{tx.user_name}</td>
                    <td><span className="tag">{TX_TYPE_LABEL[tx.type] ?? tx.type}</span></td>
                    <td className={"r num " + (tx.type === "DEPOSIT" ? "amount-out" : "amount-in")}>{signedVnd(tx)}</td>
                    <td className="r num">{formatVnd(tx.balance_after)}</td>
                    <td>{noteOf(tx)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pager page={page - 1} pages={meta.total_pages} size={LIMIT} total={meta.total}
            onPage={(n) => update({ page: n + 1 })} />
        </>
      )}
    </>
  );
}
