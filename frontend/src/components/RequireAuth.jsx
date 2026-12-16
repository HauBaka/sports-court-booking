import { Navigate, Outlet, useLocation } from "react-router-dom";

/**
 * Redirect ve /login neu chua co token.
 * Truyen state.from de LoginPage co the quay lai dung trang sau khi dang nhap.
 */
export default function RequireAuth() {
  const location = useLocation();
  const hasToken = Boolean(localStorage.getItem("access_token"));
  if (!hasToken)
    return <Navigate to="/login" replace state={{ from: location.pathname + location.search }} />;
  return <Outlet />;
}
