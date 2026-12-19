/** Chữ viết tắt từ tên — "Nguyễn Minh" → "NM" */
function initials(name = "") {
  return name.split(" ").filter(Boolean).slice(-2).map((w) => w[0].toUpperCase()).join("");
}

/**
 * UserAvatar — hiển thị ảnh đại diện của người dùng nếu có,
 * chưa có thì fallback chữ viết tắt từ tên trên nền màu nhấn.
 *
 * @param {{ user?: { name?: string, avatar_url?: string | null }, lg?: boolean }} props
 */
export default function UserAvatar({ user, lg = false }) {
  const className = lg ? "avatar avatar--lg" : "avatar";
  if (user?.avatar_url) {
    return <img className={className} src={user.avatar_url} alt="" />;
  }
  return <span className={className}>{initials(user?.name)}</span>;
}
