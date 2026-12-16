import HomePage from "../pages/HomePage";

/**
 * Route tại "/":
 *   - Khách (chưa có access_token) → chuyển tới landing page tĩnh.
 *   - Đã đăng nhập              → render HomePage (redirect theo role).
 */
export default function HomeRoute() {
  if (!localStorage.getItem("access_token")) {
    window.location.replace("/landing/index.html");
    return null;
  }
  return <HomePage />;
}
