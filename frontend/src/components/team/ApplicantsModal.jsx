import { useCallback, useEffect, useState } from "react";
import { Modal, Pager } from "../ui";
import { listApplications, reviewApplication } from "../../services/teamPostService";
import { hasStarted } from "../../utils/teamPost";

const LABEL = { PENDING: "Chờ duyệt", ACCEPTED: "Đã nhận", REJECTED: "Đã từ chối" };
const BADGE = { PENDING: "badge--pending", ACCEPTED: "badge--deposited", REJECTED: "badge--cancelled" };
const LIMIT = 10;

export default function ApplicantsModal({ post, onClose, onChanged }) {
  const [data, setData] = useState(null);
  const [page, setPage] = useState(0);
  const [accepted, setAccepted] = useState(post.accepted_count);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(
    () =>
      listApplications(post.id, { page: page + 1, limit: LIMIT })
        .then(setData)
        .catch((err) => setError(err.message)),
    [post.id, page]
  );
  useEffect(() => { load(); }, [load]);

  const isFull = accepted >= post.players_needed;
  // Đủ người, bài đã đóng hoặc đã tới giờ thì ẩn nút duyệt
  const canReview = post.status === "OPEN" && !isFull && !hasStarted(post.start_at);

  const decide = async (appId, status) => {
    // Nhận người cuối thì BE đóng bài và tự từ chối các đơn còn lại
    const isLast = status === "ACCEPTED" && accepted + 1 >= post.players_needed;
    if (isLast && !window.confirm("Nhận người này sẽ đóng bài và từ chối các đơn còn lại. Tiếp tục?")) return;
    setBusy(true);
    setError("");
    try {
      await reviewApplication(post.id, appId, status);
      if (status === "ACCEPTED") setAccepted((n) => n + 1);
      onChanged();
    } catch (err) {
      setError(err.message);
    }
    await load(); // BE có thể tự từ chối các đơn còn lại
    setBusy(false);
  };

  return (
    <Modal title="Người đăng ký" onClose={onClose}
      footer={<button className="btn btn--ghost" onClick={onClose}>Đóng</button>}>
      <p className="muted small">{accepted}/{post.players_needed} người đã nhận</p>
      {isFull ? (
        <p className="notice notice--ok" role="status">
          Bài đã đủ người và tự đóng, các đơn còn lại đã bị từ chối.
        </p>
      ) : post.status === "CLOSED" && (
        // BE tự đóng bài khi tới giờ chơi dù chưa đủ người
        <p className="notice notice--warn" role="status">
          Đã tới giờ chơi nên bài đã đóng, các đơn còn chờ đã bị từ chối.
        </p>
      )}
      {error && <p className="notice notice--danger" role="alert">{error}</p>}
      {!data && !error && <p>Đang tải...</p>}
      {data?.data.length === 0 && <p className="muted">Chưa có ai đăng ký.</p>}
      {data?.data.map((a) => (
        <div key={a.id} className="row between team-applicant">
          <div>
            <div>{a.name}</div>
            {a.message && <div className="small ink2">{a.message}</div>}
          </div>
          {a.status === "PENDING" && canReview ? (
            <span className="row">
              <button className="btn btn--sm btn--primary" disabled={busy}
                onClick={() => decide(a.id, "ACCEPTED")}>Nhận</button>
              <button className="btn btn--sm btn--ghost" disabled={busy}
                onClick={() => decide(a.id, "REJECTED")}>Từ chối</button>
            </span>
          ) : (
            <span className={`badge ${BADGE[a.status] ?? ""}`}>{LABEL[a.status]}</span>
          )}
        </div>
      ))}
      {data && (
        <Pager page={page} pages={data.meta.total_pages} size={LIMIT}
          total={data.meta.total} onPage={setPage} />
      )}
    </Modal>
  );
}
