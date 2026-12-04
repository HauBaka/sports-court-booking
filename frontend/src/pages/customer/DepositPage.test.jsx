import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import DepositPage from "./DepositPage";
import { getBookingDetail } from "../../services/bookingService";

vi.mock("../../services/bookingService", () => ({
  getBookingDetail: vi.fn(),
  depositBooking: vi.fn(),
}));
vi.mock("../../context/UserContext", () => ({
  useUser: () => ({ fetchUser: vi.fn() }),
}));

const holdUntil = () => new Date(Date.now() + 5 * 60 * 1000).toISOString();

const detail = (over = {}) => ({
  id: 105,
  court_name: "Sân 1",
  facility_name: "Cơ sở A",
  play_date: "2026-12-10",
  status: "PENDING_DEPOSIT",
  pricing_summary: { total_amount: 270000, deposit_amount: 81000 },
  hold_expires_at: holdUntil(),
  ...over,
});

function setup(state) {
  return render(
    <MemoryRouter initialEntries={[{ pathname: "/bookings/105/deposit", state }]}>
      <Routes>
        <Route path="/bookings/:id/deposit" element={<DepositPage />} />
      </Routes>
    </MemoryRouter>
  );
}

describe("DepositPage", () => {
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it("không có state thì lấy đơn từ API, hiện tiền cọc và đếm ngược", async () => {
    getBookingDetail.mockResolvedValue({ data: detail() });
    setup();

    expect(await screen.findByRole("button", { name: /Xác nhận đặt cọc 81\.000 ₫/ })).toBeTruthy();
    expect(getBookingDetail).toHaveBeenCalledWith("105");
    expect(screen.getByText("Cơ sở A")).toBeTruthy();
    expect(screen.getByText(/Hết hạn sau 0[45]:\d\d/)).toBeTruthy();
    expect(screen.getByText("189.000 ₫")).toBeTruthy();
  });

  it("đơn không tồn tại hoặc không phải của mình thì báo lỗi", async () => {
    getBookingDetail.mockRejectedValue({
      code: "AUTH_FORBIDDEN",
      message: "Bạn không có quyền xem đơn đặt sân này.",
    });
    setup();

    expect((await screen.findByRole("alert")).textContent).toMatch(/không có quyền/);
    expect(screen.queryByRole("button", { name: /đặt cọc/i })).toBeNull();
  });

  it("đơn đã cọc thì không hiện nút đặt cọc", async () => {
    getBookingDetail.mockResolvedValue({ data: detail({ status: "DEPOSITED", hold_expires_at: null }) });
    setup();

    expect((await screen.findByRole("alert")).textContent).toMatch(/không còn ở trạng thái chờ cọc/);
    expect(screen.queryByRole("button", { name: /đặt cọc/i })).toBeNull();
  });

  it("có state từ trang xác nhận thì không gọi API chi tiết", () => {
    setup({
      booking: {
        booking_id: 105,
        court_name: "Sân 1",
        play_date: "2026-12-10",
        total_amount: 270000,
        deposit_amount_required: 81000,
        hold_expires_at: holdUntil(),
      },
    });

    expect(screen.getByRole("button", { name: /Xác nhận đặt cọc/ })).toBeTruthy();
    expect(getBookingDetail).not.toHaveBeenCalled();
  });
});
