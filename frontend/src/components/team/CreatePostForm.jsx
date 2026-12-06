import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import Empty from "../Empty";
import { Select } from "../ui";
import { listBookings } from "../../services/bookingService";
import { createTeamPost } from "../../services/teamPostService";
import { useUser } from "../../context/UserContext";
import { formatDate, formatHour, hasStarted } from "../../utils/teamPost";

export default function CreatePostForm({ onCreated }) {
  const { user } = useUser();
  const [bookings, setBookings] = useState(null); // null = đang tải
  const [bookingId, setBookingId] = useState("");
  const [title, setTitle] = useState("");
  const [need, setNeed] = useState(1);
  const [error, setError] = useState("");
  const [sending, setSending] = useState(false);

  useEffect(() => {
    if (!user) return;
    listBookings({ status: "DEPOSITED", limit: 100 })
      .then((res) => {
        // 6.2 chỉ nhận đơn của chính người gọi và chưa tới giờ chơi
        // (owner gọi 3.5 còn nhận cả đơn của khách tại cơ sở mình)
        const list = res.data.filter((b) => b.user_id === user.id && !hasStarted(b.start_at));
        setBookings(list);
        if (list.length) setBookingId(String(list[0].id));
      })
      .catch((err) => { setBookings([]); setError(err.message); });
  }, [user]);

  const submit = async (e) => {
    e.preventDefault();
    if (!title.trim()) return setError("Vui lòng nhập tiêu đề.");
    setSending(true);
    setError("");
    try {
      await createTeamPost({ booking_id: Number(bookingId), title: title.trim(), players_needed: Number(need) });
      setTitle("");
      onCreated();
    } catch (err) {
      setError(err.message);
    } finally {
      setSending(false);
    }
  };

  if (bookings === null) return <p>Đang tải...</p>;
  if (error && !bookings.length) return <p className="notice notice--danger" role="alert">{error}</p>;
  if (!bookings.length)
    return (
      <Empty title="Bạn chưa có đơn đã cọc sắp chơi">
        <Link className="link" to="/courts">Tìm sân để đặt</Link>
      </Empty>
    );

  return (
    <form className="card team-form" onSubmit={submit}>
      <h2>Đăng bài tìm đồng đội</h2>
      <div className="form-grid">
        <div className="field full">
          <label htmlFor="tp-booking">Đơn đã cọc</label>
          <Select id="tp-booking" value={bookingId} onChange={(e) => setBookingId(e.target.value)}>
            {bookings.map((b) => (
              <option key={b.id} value={b.id}>
                {`#${b.id} · ${b.facility_name} · ${b.court_name} · ${formatDate(b.play_date)} ${formatHour(b.start_at)}`}
              </option>
            ))}
          </Select>
        </div>
        <div className="field full">
          <label htmlFor="tp-title">Tiêu đề</label>
          <input id="tp-title" className="input" maxLength={500} value={title}
            onChange={(e) => setTitle(e.target.value)} />
        </div>
        <div className="field">
          <label htmlFor="tp-need">Số người cần</label>
          <input id="tp-need" className="input" type="number" min={1} step={1} required value={need}
            onChange={(e) => setNeed(e.target.value)} />
        </div>
      </div>
      {error && <p className="notice notice--danger" role="alert">{error}</p>}
      <button className="btn btn--primary" disabled={sending}>Đăng bài</button>
    </form>
  );
}
