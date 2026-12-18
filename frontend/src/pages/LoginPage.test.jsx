import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { RoleProvider } from "../context/RoleContext";
import { UserProvider } from "../context/UserContext";
import LoginPage from "./LoginPage";
import { login } from "../services/authService";

vi.mock("../services/authService", () => ({ login: vi.fn(), getMe: vi.fn() }));

/** Stub trang xác nhận — hiển thị location.state để kiểm tra payload được forward đúng. */
function BookingConfirmStub() {
  const loc = useLocation();
  const s = loc.state ?? {};
  return (
    <p>BOOKING_CONFIRM:courtId={s.courtId}:playDate={s.playDate}</p>
  );
}

function setup(entry) {
  render(
    <RoleProvider>
      <UserProvider>
        <MemoryRouter initialEntries={[entry ?? "/"]}>
          <Routes>
            <Route path="/team-posts" element={<p>Trang ghép đội</p>} />
            <Route path="/booking/confirm" element={<BookingConfirmStub />} />
            <Route path="*" element={<LoginPage />} />
          </Routes>
        </MemoryRouter>
      </UserProvider>
    </RoleProvider>
  );
}

function fillAndSubmit(email, password) {
  fireEvent.change(screen.getByLabelText("Email"), { target: { value: email } });
  fireEvent.change(screen.getByLabelText("Mật khẩu"), { target: { value: password } });
  fireEvent.click(screen.getByRole("button", { name: "Đăng nhập" }));
}

describe("LoginPage", () => {
  afterEach(() => {
    cleanup();
    localStorage.clear();
    vi.clearAllMocks();
  });

  it("báo lỗi khi bỏ trống và không gọi API", () => {
    setup();
    fireEvent.click(screen.getByRole("button", { name: "Đăng nhập" }));
    expect(screen.getByText("Email không hợp lệ.")).toBeTruthy();
    expect(screen.getByText("Vui lòng nhập mật khẩu.")).toBeTruthy();
    expect(login).not.toHaveBeenCalled();
  });

  it("đăng nhập thành công thì lưu access_token", async () => {
    login.mockResolvedValue({ data: { access_token: "abc", user: { role: "admin" } } });
    setup();
    fillAndSubmit("admin@example.com", "12345678");
    await waitFor(() => expect(localStorage.getItem("access_token")).toBe("abc"));
  });

  it("hiện thông báo lỗi từ API", async () => {
    login.mockRejectedValue({ code: "AUTH_INVALID_CREDENTIALS", message: "Sai thông tin." });
    setup();
    fillAndSubmit("a@b.com", "wrongpass");
    // AUTH_INVALID_CREDENTIALS hien loi tai field password
    expect(await screen.findByText("Email hoặc mật khẩu không chính xác.")).toBeTruthy();
  });

  it("có link Quên mật khẩu trỏ tới /forgot-password", () => {
    setup();
    expect(screen.getByRole("link", { name: "Quên mật khẩu?" }).getAttribute("href")).toBe("/forgot-password");
  });

  it("đăng nhập xong thì quay lại trang trong location.state.from", async () => {
    login.mockResolvedValue({ data: { access_token: "abc", user: { role: "customer" } } });
    setup({ pathname: "/login", state: { from: "/team-posts" } });
    fillAndSubmit("a@example.com", "12345678");
    expect(await screen.findByText("Trang ghép đội")).toBeTruthy();
  });

  it("đăng nhập với fromState thì forward payload sang trang đích", async () => {
    login.mockResolvedValue({ data: { access_token: "abc", user: { role: "customer" } } });
    const fromState = { courtId: 101, playDate: "2026-12-20", timeSlotIds: [11], services: [] };
    setup({
      pathname: "/login",
      state: { from: "/booking/confirm", fromState },
    });
    fillAndSubmit("a@example.com", "12345678");
    // Trang đích nhận đúng location.state = fromState
    expect(await screen.findByText("BOOKING_CONFIRM:courtId=101:playDate=2026-12-20")).toBeTruthy();
  });
});
