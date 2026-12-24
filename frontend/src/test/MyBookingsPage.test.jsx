import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { MemoryRouter } from "react-router-dom";

// ── Mocks ────────────────────────────────────────────────────────
vi.mock("../services/bookingService", () => ({
  listBookings: vi.fn(),
}));
import { listBookings } from "../services/bookingService";

vi.mock("../context/RoleContext", () => ({
  useRole: vi.fn(),
}));
import { useRole } from "../context/RoleContext";

vi.mock("../context/UserContext", () => ({
  useUser: vi.fn(),
}));
import { useUser } from "../context/UserContext";

import MyBookingsPage from "../pages/customer/MyBookingsPage";

// ── Helpers ───────────────────────────────────────────────────────
function renderPage() {
  return render(
    <MemoryRouter>
      <MyBookingsPage />
    </MemoryRouter>
  );
}

function makeBookingRes(data = [], total_pages = 1) {
  return { data, meta: { page: 1, limit: 8, total: data.length, total_pages } };
}

// ── Setup / teardown ─────────────────────────────────────────────
beforeEach(() => {
  listBookings.mockResolvedValue(makeBookingRes());
  useRole.mockReturnValue({ role: "owner" });
});

afterEach(() => {
  vi.restoreAllMocks();
});

// ─────────────────────────────────────────────────────────────────
//  Owner – getMe còn đang chạy (userLoading = true, user = null)
// ─────────────────────────────────────────────────────────────────
describe("Owner – getMe đang chạy", () => {
  it("không hiện lỗi trong lúc loading", () => {
    useUser.mockReturnValue({ user: null, loading: true, fetchUser: vi.fn() });
    renderPage();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("không gọi listBookings trong lúc loading", () => {
    useUser.mockReturnValue({ user: null, loading: true, fetchUser: vi.fn() });
    renderPage();
    expect(listBookings).not.toHaveBeenCalled();
  });
});

// ─────────────────────────────────────────────────────────────────
//  Owner – getMe xong nhưng không có user (lỗi xác thực)
// ─────────────────────────────────────────────────────────────────
describe("Owner – getMe xong, user = null", () => {
  it("hiện thông báo lỗi", async () => {
    useUser.mockReturnValue({ user: null, loading: false, fetchUser: vi.fn() });
    renderPage();
    await waitFor(() =>
      expect(screen.getByRole("alert")).toBeInTheDocument()
    );
  });

  it("hiện nút Thử lại", async () => {
    useUser.mockReturnValue({ user: null, loading: false, fetchUser: vi.fn() });
    renderPage();
    await waitFor(() =>
      expect(screen.getByRole("button", { name: /thử lại/i })).toBeInTheDocument()
    );
  });

  it("nhấn Thử lại gọi fetchUser", async () => {
    const fetchUser = vi.fn();
    useUser.mockReturnValue({ user: null, loading: false, fetchUser });
    renderPage();
    const btn = await screen.findByRole("button", { name: /thử lại/i });
    await userEvent.click(btn);
    expect(fetchUser).toHaveBeenCalledTimes(1);
  });

  it("sau khi fetchUser trả về user, hiện danh sách đơn", async () => {
    const fetchUser = vi.fn();
    // Ban đầu: không có user
    const { rerender } = render(
      <MemoryRouter>
        <MyBookingsPage />
      </MemoryRouter>
    );
    useUser.mockReturnValue({ user: null, loading: false, fetchUser });

    // Giả lập fetchUser thành công → rerender với user có id
    useUser.mockReturnValue({ user: { id: 42 }, loading: false, fetchUser });
    listBookings.mockResolvedValue(makeBookingRes([]));
    rerender(
      <MemoryRouter>
        <MyBookingsPage />
      </MemoryRouter>
    );

    // Không còn alert lỗi
    await waitFor(() =>
      expect(screen.queryByRole("alert")).not.toBeInTheDocument()
    );
  });
});
