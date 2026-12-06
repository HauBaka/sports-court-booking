import { useEffect, useState } from "react";
import { getMyWallet, getMyTransactions } from "../services/walletService";
import { TX_TYPE_LABEL } from "../utils/wallet";
import { formatVnd } from "../utils/format";
import Icon from "../components/ui/Icon";

const LIMIT = 10;
const PREVIEW = 3; // mặc định chỉ hiện 3 giao dịch mới nhất

// Biểu tượng vẽ tay, cùng nét 1.8, cùng khung 20px
const ICON_PATHS = {
  TOPUP: "M12 5v14M5 12h14",
  DEPOSIT: "M7 11V8a5 5 0 0 1 10 0v3M6 11h12v9H6z",
  REFUND: "M9 14 4 9l5-5M4 9h10a6 6 0 0 1 0 12h-3",
  FORFEIT: "M12 3 2.5 20h19zM12 10v5M12 18h.01",
  SETTLE: "m5 12 5 5 9-10",
};

function TxIcon({ d, size = 16 }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={d} />
    </svg>
  );
}

const formatDateTime = (iso) =>
  new Date(iso).toLocaleString("vi-VN", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });

export default function WalletPage() {
  const [wallet, setWallet] = useState(null);
  const [type, setType] = useState("");
  const [page, setPage] = useState(1);
  const [expanded, setExpanded] = useState(false);
  const [state, setState] = useState({ status: "loading", items: [], meta: null, error: "" });
  const [reloadKey, setReloadKey] = useState(0);

  // Số dư: tải 1 lần
  useEffect(() => {
    getMyWallet().then((res) => setWallet(res.data)).catch(() => {});
  }, [reloadKey]);

  // Lịch sử: tải lại khi đổi loại hoặc đổi trang
  useEffect(() => {
    let cancelled = false;
    setState((s) => ({ ...s, status: "loading" }));
    getMyTransactions({ type, page, limit: LIMIT })
      .then((res) => {
        if (!cancelled) setState({ status: "ready", items: res.data, meta: res.meta, error: "" });
      })
      .catch((err) => {
        if (!cancelled)
          setState({ status: "error", items: [], meta: null, error: err.message || "Không tải được lịch sử." });
      });
    return () => { cancelled = true; };
  }, [type, page, reloadKey]);

  const chooseType = (value) => {
    setType(value);
    setPage(1); // đổi bộ lọc thì quay về trang 1
    setExpanded(false);
  };

  const { status, items, meta, error } = state;
  const collapsed = items.length > PREVIEW && !expanded;
  const visible = collapsed ? items.slice(0, PREVIEW) : items;
  const chips = [["", "Tất cả"], ...Object.entries(TX_TYPE_LABEL)];

  return (
    <main className="page">
      <div className="wrap">
        <div className="page-head">
          <div>
            <h1>Ví của tôi</h1>
            <p>Số dư và lịch sử giao dịch của bạn.</p>
          </div>
        </div>

        <div className="wallet">
          <section className="card wallet__board" aria-label="Số dư ví">
            <div className="wallet__top">
              <div>
                <div className="wallet__label">Số dư hiện tại</div>
                <div className="wallet__bal mono">{wallet ? formatVnd(wallet.balance) : "—"}</div>
              </div>
              <Icon name="wallet" size={26} />
            </div>
            <p className="muted small">Dùng để đặt cọc sân và nhận hoàn cọc.</p>
          </section>

          <section className="card wallet__list" aria-label="Lịch sử giao dịch">
            <div className="row between" style={{ marginBottom: 12 }}>
              <h2>Lịch sử giao dịch</h2>
              {status === "ready" && meta && <span className="muted small">{meta.total} giao dịch</span>}
            </div>

            <div className="chips" role="group" aria-label="Lọc theo loại giao dịch" style={{ marginBottom: 8 }}>
              {chips.map(([value, label]) => (
                <button
                  key={value || "all"}
                  type="button"
                  className={"chip" + (type === value ? " on" : "")}
                  aria-pressed={type === value}
                  onClick={() => chooseType(value)}
                >
                  {label}
                </button>
              ))}
            </div>

            {status === "loading" && <p className="muted" aria-busy="true">Đang tải...</p>}

            {status === "error" && (
              <div className="notice notice--danger">
                <Icon name="alert" size={16} />
                <span role="alert">{error}</span>
                <button className="btn btn--sm" type="button" onClick={() => setReloadKey((k) => k + 1)}>
                  Thử lại
                </button>
              </div>
            )}

            {status === "ready" && items.length === 0 && (
              <p className="empty">Chưa có giao dịch nào.</p>
            )}

            {status === "ready" && items.length > 0 && (
              <>
                <ul className="txl">
                  {visible.map((t) => (
                    <li key={t.id}>
                      <i className={t.type === "DEPOSIT" ? "out" : "in"}>
                        <TxIcon d={ICON_PATHS[t.type] ?? ICON_PATHS.TOPUP} />
                      </i>
                      <div className="txl__main">
                        <div>{TX_TYPE_LABEL[t.type] ?? t.type}</div>
                        <div className="small muted">
                          {formatDateTime(t.created_at)}
                          {t.related_booking_id != null && <> · Đơn #{t.related_booking_id}</>}
                        </div>
                      </div>
                      <div style={{ textAlign: "right" }}>
                        <b className="mono">{formatVnd(t.amount)}</b>
                        <div className="small muted">Số dư sau: {formatVnd(t.balance_after)}</div>
                      </div>
                    </li>
                  ))}
                </ul>

                {collapsed && (
                  <button className="btn btn--ghost btn--block" type="button" onClick={() => setExpanded(true)}>
                    Xem thêm ({meta.total - PREVIEW})
                  </button>
                )}

                {!collapsed && meta.total_pages > 1 && (
                  <div className="pager">
                    <span className="pager__count mono">Trang {meta.page} / {meta.total_pages}</span>
                    <button className="pager__btn" type="button" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>Trước</button>
                    <button className="pager__btn" type="button" disabled={page >= meta.total_pages} onClick={() => setPage((p) => p + 1)}>Sau</button>
                  </div>
                )}
              </>
            )}
          </section>
        </div>
      </div>
    </main>
  );
}
