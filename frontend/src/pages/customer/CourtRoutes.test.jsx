/**
 * Tests cho routing liên quan đến courts:
 *   - /courts            công khai (không cần đăng nhập)
 *   - /courts/:id        công khai
 *   - /booking/confirm   yêu cầu đăng nhập, redirect về /login với state.from
 *   - /bookings          yêu cầu đăng nhập, redirect về /login với state.from
 *   - /bookings/:id      yêu cầu đăng nhập, redirect về /login với state.from
 *   - /bookings/:id/deposit  yêu cầu đăng nhập
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import RequireAuth from "../../components/RequireAuth";

// ── Trang stub hiển thị state.from để kiểm tra redirect-back ──
function LoginStub() {
  const loc = useLocation();
  return <p>LOGIN:{loc.state?.from ?? "none"}</p>;
}

function setupRoutes(initialPath) {
  render(
    <MemoryRouter initialEntries={[initialPath]}>
      <Routes>
        {/* Public routes */}
        <Route path="/courts" element={<p>FIND_COURTS</p>} />
        <Route path="/courts/:id" element={<p>COURT_DETAIL</p>} />

        {/* Protected routes — mirrors App.jsx */}
        <Route element={<RequireAuth />}>
          <Route path="/booking/confirm" element={<p>BOOKING_CONFIRM</p>} />
          <Route path="/bookings" element={<p>MY_BOOKINGS</p>} />
          <Route path="/bookings/:id" element={<p>BOOKING_DETAIL</p>} />
          <Route path="/bookings/:id/deposit" element={<p>DEPOSIT</p>} />
        </Route>

        <Route path="/login" element={<LoginStub />} />
      </Routes>
    </MemoryRouter>
  );
}

describe("Courts public routes", () => {
  afterEach(() => {
    cleanup();
    localStorage.clear();
  });

  it("/courts hiện cho khách chưa đăng nhập mà không redirect", () => {
    setupRoutes("/courts");
    expect(screen.getByText("FIND_COURTS")).toBeTruthy();
    expect(screen.queryByText(/LOGIN/)).toBeNull();
  });

  it("/courts/:id hiện cho khách chưa đăng nhập mà không redirect", () => {
    setupRoutes("/courts/42");
    expect(screen.getByText("COURT_DETAIL")).toBeTruthy();
    expect(screen.queryByText(/LOGIN/)).toBeNull();
  });

  it("/courts hiện cho người đã đăng nhập", () => {
    localStorage.setItem("access_token", "tok");
    setupRoutes("/courts");
    expect(screen.getByText("FIND_COURTS")).toBeTruthy();
  });

  it("/courts/:id hiện cho người đã đăng nhập", () => {
    localStorage.setItem("access_token", "tok");
    setupRoutes("/courts/5");
    expect(screen.getByText("COURT_DETAIL")).toBeTruthy();
  });
});

describe("Booking routes yêu cầu đăng nhập", () => {
  afterEach(() => {
    cleanup();
    localStorage.clear();
    vi.clearAllMocks();
  });

  it("/booking/confirm chưa đăng nhập → redirect /login với state.from", () => {
    setupRoutes("/booking/confirm");
    expect(screen.getByText("LOGIN:/booking/confirm")).toBeTruthy();
    expect(screen.queryByText("BOOKING_CONFIRM")).toBeNull();
  });

  it("/bookings chưa đăng nhập → redirect /login với state.from", () => {
    setupRoutes("/bookings");
    expect(screen.getByText("LOGIN:/bookings")).toBeTruthy();
    expect(screen.queryByText("MY_BOOKINGS")).toBeNull();
  });

  it("/bookings/:id chưa đăng nhập → redirect /login với state.from đúng", () => {
    setupRoutes("/bookings/99");
    expect(screen.getByText("LOGIN:/bookings/99")).toBeTruthy();
    expect(screen.queryByText("BOOKING_DETAIL")).toBeNull();
  });

  it("/bookings/:id/deposit chưa đăng nhập → redirect /login với state.from", () => {
    setupRoutes("/bookings/99/deposit");
    expect(screen.getByText("LOGIN:/bookings/99/deposit")).toBeTruthy();
    expect(screen.queryByText("DEPOSIT")).toBeNull();
  });

  it("/booking/confirm hiện cho người đã đăng nhập", () => {
    localStorage.setItem("access_token", "tok");
    setupRoutes("/booking/confirm");
    expect(screen.getByText("BOOKING_CONFIRM")).toBeTruthy();
    expect(screen.queryByText(/LOGIN/)).toBeNull();
  });

  it("/bookings hiện cho người đã đăng nhập", () => {
    localStorage.setItem("access_token", "tok");
    setupRoutes("/bookings");
    expect(screen.getByText("MY_BOOKINGS")).toBeTruthy();
    expect(screen.queryByText(/LOGIN/)).toBeNull();
  });

  it("/bookings/:id hiện cho người đã đăng nhập", () => {
    localStorage.setItem("access_token", "tok");
    setupRoutes("/bookings/99");
    expect(screen.getByText("BOOKING_DETAIL")).toBeTruthy();
    expect(screen.queryByText(/LOGIN/)).toBeNull();
  });
});
