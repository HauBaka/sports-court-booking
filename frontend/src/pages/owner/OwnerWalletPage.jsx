import { useEffect, useState } from "react";
import { getMyWallet, getMyTransactions } from "../../services/walletService";
import { TX_TYPE_LABEL } from "../../utils/wallet";
import { formatVnd } from "../../utils/format";
import Icon from "../../components/ui/Icon";

const LIMIT = 20;

/** Chip lọc loại giao dịch (đủ 5 loại theo spec 5.2) */
const FILTER_CHIPS = [["", "Tất cả"], ...Object.entries(TX_TYPE_LABEL)];

/** Format UTC ISO "2026-12-07T17:10:00Z" → "T3 08/12 · 00:10" theo giờ Việt Nam (UTC+7) */
function fmtDateTime(iso) {
  if (!iso) return "";
  const d = new Date(iso);
  const vn = new Date(d.getTime() + 7 * 60 * 60 * 1000);
  const WD = ["CN", "T2", "T3", "T4", "T5", "T6", "T7"];
  const dow = WD[vn.getUTCDay()];
  const dd  = String(vn.getUTCDate()).padStart(2, "0");
  const mm  = String(vn.getUTCMonth() + 1).padStart(2, "0");
  const hh  = String(vn.getUTCHours()).padStart(2, "0");
  const min = String(vn.getUTCMinutes()).padStart(2, "0");
  return `${dow} ${dd}/${mm} · ${hh}:${min}`;
}

/** API 5.2 luôn trả amount > 0; dấu suy từ type (chỉ DEPOSIT là tiền ra) */
function fmtSigned(tx) {
  const sign = tx.type === "DEPOSIT" ? "−" : "+";
  return `${sign}${formatVnd(tx.amount)}`;
}

export default function OwnerWalletPage() {
  /* ── Số dư ── */
  const [wallet, setWallet] = useState(null);

  /* ── Giao dịch ── */
  const [type, setType] = useState("");
  const [page, setPage] = useState(1);
  const [txState, setTxState] = useState({ status: "loading", items: [], meta: null, error: "" });
  const [reload, setReload] = useState(0);

  /* Tải số dư */
  useEffect(() => {
    let cancelled = false;
    getMyWallet()
      .then((r) => {
        if (!cancelled) setWallet(r.data);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [reload]);

  /* Tải danh sách phân trang theo bộ lọc */
  useEffect(() => {
    let cancelled = false;
    setTxState((s) => ({ ...s, status: "loading" }));
    getMyTransactions({ type, page, limit: LIMIT })
      .then((r) => {
        if (!cancelled)
          setTxState({ status: "ready", items: r.data ?? [], meta: r.meta, error: "" });
      })
      .catch((e) => {
        if (!cancelled)
          setTxState({ status: "error", items: [], meta: null, error: e.message || "Không tải được lịch sử." });
      });
    return () => {
      cancelled = true;
    };
  }, [type, page, reload]);

  const changeType = (t) => {
    setType(t);
    setPage(1);
  };

  const { status, items, meta, error } = txState;

  return (
    <>
      <div className="page-head">
        <h1>Ví của tôi</h1>
      </div>

      <div className="wallet">
        {/* ── Cột trái: số dư ── */}
        <section className="card wallet__board" aria-label="Số dư">
          <div className="wallet__top">
            <div>
              <div className="wallet__label">Số dư hiện tại</div>
              <div className="wallet__bal mono">
                {wallet ? formatVnd(wallet.balance) : "—"}
              </div>
            </div>
          </div>
        </section>

        {/* ── Cột phải: danh sách giao dịch ── */}
        <section className="card wallet__list" aria-label="Giao dịch">
          <div className="row between" style={{ marginBottom: 12 }}>
            <h2>Giao dịch</h2>
            <div className="seg seg--scroll" role="group" aria-label="Lọc theo loại giao dịch">
              {FILTER_CHIPS.map(([v, l]) => (
                <button
                  key={v || "all"}
                  type="button"
                  className={type === v ? "on" : ""}
                  aria-pressed={type === v}
                  onClick={() => changeType(v)}
                >
                  {l}
                </button>
              ))}
            </div>
          </div>

          {/* Trạng thái */}
          {status === "loading" && (
            <div className="stack" style={{ "--gap": "0px" }} aria-hidden="true">
              {[1, 2, 3, 4, 5, 6].map((i) => (
                <div key={i} className="skel-row">
                  <div className="skel skel-line" />
                  <div className="skel skel-line" style={{ width: "80%" }} />
                  <div className="skel skel-line" style={{ width: "60%" }} />
                  <div className="skel skel-line" style={{ width: "70%", justifySelf: "end" }} />
                </div>
              ))}
            </div>
          )}

          {status === "error" && (
            <div className="notice notice--danger">
              <Icon name="alert" size={16} />
              <span role="alert">{error}</span>
              <button
                className="btn btn--sm btn--ghost"
                type="button"
                style={{ marginLeft: "auto" }}
                onClick={() => setReload((k) => k + 1)}
              >
                Thử lại
              </button>
            </div>
          )}

          {status === "ready" && items.length === 0 && (
            <div className="empty">
              <h3>Chưa có giao dịch nào</h3>
              <p>Giao dịch hiện ở đây khi có quyết toán, bồi thường, đặt cọc hoặc nạp tiền.</p>
            </div>
          )}

          {status === "ready" && items.length > 0 && (
            <ul className="txl">
              {items.map((t) => {
                const isOut = t.type === "DEPOSIT";
                const label = TX_TYPE_LABEL[t.type] ?? t.type;
                return (
                  <li key={t.id}>
                    <i className={isOut ? "out" : "in"} aria-hidden="true">
                      {isOut ? "−" : "+"}
                    </i>
                    <div className="txl__main">
                      <div>
                        {label}
                        {t.related_booking_id != null && (
                          <span className="mono muted" style={{ fontSize: 12, marginLeft: 6 }}>
                            · Đơn #{t.related_booking_id}
                          </span>
                        )}
                      </div>
                      <div className="small muted">
                        <span className="mono">{fmtDateTime(t.created_at)}</span>
                        {" · "}
                        <span className="mono">#{t.id}</span>
                      </div>
                    </div>
                    <div style={{ textAlign: "right" }}>
                      <b className={"mono " + (isOut ? "amount-out" : "amount-in")}>
                        {fmtSigned(t)}
                      </b>
                      {t.balance_after != null && (
                        <div className="small muted">Số dư sau: {formatVnd(t.balance_after)}</div>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}

          {/* Phân trang */}
          {status === "ready" && meta && meta.total_pages > 1 && (
            <nav className="pager" aria-label="Phân trang giao dịch" style={{ marginTop: 12 }}>
              <span className="pager__count mono">
                {(page - 1) * LIMIT + 1}–{Math.min(meta.total, page * LIMIT)} / {meta.total}
              </span>
              <button
                className="pager__btn"
                type="button"
                disabled={page <= 1}
                onClick={() => setPage((p) => p - 1)}
                aria-label="Trang trước"
              >
                <Icon name="chevL" size={16} />
              </button>
              <button className="pager__btn mono" type="button" aria-current="page">
                {page}
              </button>
              <button
                className="pager__btn"
                type="button"
                disabled={page >= meta.total_pages}
                onClick={() => setPage((p) => p + 1)}
                aria-label="Trang sau"
              >
                <Icon name="chevR" size={16} />
              </button>
            </nav>
          )}
        </section>
      </div>
    </>
  );
}
