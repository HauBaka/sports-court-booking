import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import Empty from "../../components/Empty";
import { Pager } from "../../components/ui";
import ApplyModal from "../../components/team/ApplyModal";
import CreatePostForm from "../../components/team/CreatePostForm";
import ApplicantsModal from "../../components/team/ApplicantsModal";
import { useRole } from "../../context/RoleContext";
import { useUser } from "../../context/UserContext";
import { listTeamPosts } from "../../services/teamPostService";
import { formatDate, formatHour, hasStarted } from "../../utils/teamPost";
import "../../styles/team.css";

const LIMIT = 9;
const STATUS = { OPEN: "Đang mở", CLOSED: "Đã đóng", CANCELLED: "Đã hủy" };

export default function TeamPostsPage() {
  const { role } = useRole();
  const { user } = useUser();
  const [tab, setTab] = useState("all");
  const [status, setStatus] = useState("OPEN");
  const [page, setPage] = useState(0);
  const [reloadKey, setReloadKey] = useState(0);
  const [result, setResult] = useState({ loading: true, items: [], total: 0, pages: 0, error: "" });
  const [applying, setApplying] = useState(null);
  const [reviewing, setReviewing] = useState(null);
  const [showForm, setShowForm] = useState(false);
  const mine = tab === "mine";

  useEffect(() => {
    let cancelled = false;
    setResult((r) => ({ ...r, loading: true, error: "" }));
    listTeamPosts({ status, mine, page: page + 1, limit: LIMIT })
      .then((res) => {
        if (!cancelled)
          setResult({ loading: false, items: res.data, total: res.meta.total, pages: res.meta.total_pages, error: "" });
      })
      .catch((err) => {
        if (!cancelled) setResult({ loading: false, items: [], total: 0, pages: 0, error: err.message });
      });
    return () => { cancelled = true; };
  }, [status, mine, page, reloadKey]);

  const reload = () => setReloadKey((k) => k + 1);
  const changeView = (nextTab, nextStatus = "OPEN") => {
    setTab(nextTab);
    setStatus(nextStatus);
    setPage(0);
    setShowForm(false);
  };

  const action = (p) => {
    if (mine)
      return <button className="btn btn--sm" onClick={() => setReviewing(p)}>Người đăng ký</button>;
    if (!localStorage.getItem("access_token"))
      return (
        <Link className="btn btn--primary btn--sm" to="/login" state={{ from: "/team-posts" }}>
          Xin tham gia
        </Link>
      );
    if (role !== "customer" && role !== "owner") return null; // 6.3 cho customer và owner, admin không dùng ghép đội
    if (!user) return null; // chưa biết bài có phải của mình không
    if (p.user_id === user.id)
      return <button className="btn btn--sm" onClick={() => changeView("mine")}>Bài của bạn</button>;
    return (
      <button className="btn btn--primary btn--sm" disabled={hasStarted(p.start_at)}
        onClick={() => setApplying(p)}>
        {hasStarted(p.start_at) ? "Đã tới giờ chơi" : "Xin tham gia"}
      </button>
    );
  };

  return (
    <main className="page">
      <div className="wrap">
        <div className="page-head"><h1>Ghép đội</h1></div>

        {(role === "customer" || role === "owner") && (
          <div className="chips team-filter">
            <button className={"chip" + (!mine ? " on" : "")} onClick={() => changeView("all")}>Tất cả bài</button>
            <button className={"chip" + (mine ? " on" : "")} onClick={() => changeView("mine")}>Bài của tôi</button>
          </div>
        )}

        {mine && (
          <>
            {showForm ? (
              <CreatePostForm onCreated={() => { changeView("mine"); reload(); }} />
            ) : (
              <button className="btn btn--primary team-new" onClick={() => setShowForm(true)}>
                Đăng bài mới
              </button>
            )}
            <div className="chips team-filter">
              {Object.entries(STATUS).map(([value, label]) => (
                <button key={value} className={"chip" + (status === value ? " on" : "")}
                  onClick={() => changeView("mine", value)}>{label}</button>
              ))}
            </div>
          </>
        )}

        {result.loading && <p>Đang tải...</p>}
        {result.error && <p className="notice notice--danger" role="alert">{result.error}</p>}
        {!result.loading && !result.error && result.items.length === 0 && <Empty title="Chưa có bài nào" />}

        {!result.loading && (
          <div className="team-grid">
            {result.items.map((p) => (
              <article key={p.id} className="card team-card fade-in">
                <div className="row between">
                  <span className="tag">{p.court_name}</span>
                  <span className="small muted">{p.accepted_count}/{p.players_needed} người đã nhận</span>
                </div>
                <h3>{p.facility_name}</h3>
                <div className="small ink2">{formatDate(p.play_date)} · {formatHour(p.start_at)}</div>
                <p className="ink2 team-card__note">{p.title}</p>
                <div className="bar">
                  <i style={{ width: `${Math.min(100, (p.accepted_count / p.players_needed) * 100)}%` }} />
                </div>
                <div className="row between team-card__foot">
                  <span className="small">{p.author_name}</span>
                  {action(p)}
                </div>
              </article>
            ))}
          </div>
        )}

        <Pager page={page} pages={result.pages} size={LIMIT} total={result.total} onPage={setPage} />
      </div>

      {applying && <ApplyModal post={applying} onClose={() => setApplying(null)} />}
      {reviewing && (
        <ApplicantsModal post={reviewing} onClose={() => setReviewing(null)} onChanged={reload} />
      )}
    </main>
  );
}
