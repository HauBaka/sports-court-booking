import { useState } from "react";
import { Modal } from "../ui";
import { applyTeamPost } from "../../services/teamPostService";
import { APPLY_ERRORS } from "../../utils/teamPost";

export default function ApplyModal({ post, onClose }) {
  const [message, setMessage] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState("");

  const submit = async (e) => {
    e.preventDefault();
    setSending(true);
    setError("");
    try {
      const res = await applyTeamPost(post.id, message.trim() || null);
      setDone(res.message);
    } catch (err) {
      setError(APPLY_ERRORS[err.code] || err.message);
    } finally {
      setSending(false);
    }
  };

  return (
    <Modal title="Xin tham gia" onClose={onClose}>
      <p className="muted small">{post.title}</p>
      {done ? (
        <p className="notice notice--ok" role="status">{done}</p>
      ) : (
        <form onSubmit={submit}>
          <div className="field">
            <label htmlFor="apply-msg">Lời nhắn (không bắt buộc)</label>
            <textarea id="apply-msg" className="textarea" maxLength={1000}
              value={message} onChange={(e) => setMessage(e.target.value)} />
          </div>
          {error && <p className="notice notice--danger" role="alert">{error}</p>}
          <div className="modal__foot">
            <button className="btn btn--primary" disabled={sending}>
              {sending ? "Đang gửi..." : "Gửi"}
            </button>
          </div>
        </form>
      )}
      <div className="modal__foot">
        <button type="button" className="btn btn--ghost" onClick={onClose}>Đóng</button>
      </div>
    </Modal>
  );
}