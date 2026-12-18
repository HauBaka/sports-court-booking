import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import BookingConfirmPage from "./BookingConfirmPage";
import { calculatePrice, createBooking } from "../../services/bookingService";

vi.mock("../../services/bookingService", () => ({
  calculatePrice: vi.fn(),
  createBooking: vi.fn(),
}));

const price = {
  court_name: "Sân 1",
  facility_name: "Cơ sở A",
  play_date: "2026-12-20",
  time_range: "18:00 - 20:00",
  slots_breakdown: [
    { time_slot_id: 11, start_time: "18:00:00", end_time: "19:00:00", applied_rule: "Giờ thường", multiplier: 1, final_price: 100000 },
    { time_slot_id: 12, start_time: "19:00:00", end_time: "20:00:00", applied_rule: "Giờ thường", multiplier: 1, final_price: 100000 },
  ],
  pricing_summary: { subtotal: 200000, service_total: 0, grand_total_amount: 200000 },
  deposit_policy: { deposit_percentage: 30, deposit_amount_required: 60000, remaining_amount_due_at_court: 140000 },
  user_wallet_status: { is_balance_sufficient: true, current_balance: 500000, balance_after_deposit: 440000 },
};

const booked = {
  booking_id: 10,
  court_name: "Sân 1",
  play_date: "2026-12-20",
  deposit_amount_required: 60000,
  hold_expires_at: new Date(Date.now() + 5 * 60 * 1000).toISOString(),
};

const baseState = { facilityId: "7", courtId: 3, playDate: "2026-12-20", timeSlotIds: [11, 12], services: [] };

function setup(state = baseState) {
  return render(
    <MemoryRouter initialEntries={["/courts", { pathname: "/booking/confirm", state }]} initialIndex={1}>
      <Routes>
        <Route path="/booking/confirm" element={<BookingConfirmPage />} />
        <Route path="/courts" element={<p>Trang tìm sân</p>} />
        <Route path="/bookings" element={<p>Trang lịch đặt</p>} />
        <Route path="/bookings/:id" element={<p>Trang chi tiết đơn</p>} />
        <Route path="/courts/:id" element={<p>Trang chọn khung giờ</p>} />
      </Routes>
    </MemoryRouter>
  );
}

const bookBtn = () => screen.findByRole("button", { name: /Xác nhận đặt sân & cọc/ });

describe("BookingConfirmPage", () => {
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it("lỗi mạng vẫn giữ nút đặt và bấm lại được", async () => {
    calculatePrice.mockResolvedValue({ data: price });
    createBooking
      .mockRejectedValueOnce({ code: "NETWORK_ERROR", message: "Không thể kết nối đến máy chủ. Vui lòng thử lại!" })
      .mockResolvedValueOnce({ data: booked });
    setup();

    fireEvent.click(await bookBtn());
    expect(await screen.findByText(/Không thể kết nối đến máy chủ/)).toBeTruthy();

    fireEvent.click(await bookBtn()); // nút vẫn còn
    expect(await screen.findByText("Giữ chỗ thành công!")).toBeTruthy();
    expect(createBooking).toHaveBeenCalledTimes(2);
  });

  it("lỗi 5xx vẫn giữ nút đặt", async () => {
    calculatePrice.mockResolvedValue({ data: price });
    createBooking.mockRejectedValue({ code: "INTERNAL_ERROR", message: "Lỗi máy chủ." });
    setup();

    fireEvent.click(await bookBtn());
    expect(await screen.findByText("Lỗi máy chủ.")).toBeTruthy();
    expect(await bookBtn()).toBeTruthy();
  });

  it("409 ẩn nút đặt, bấm quay lại thì về trang sân", async () => {
    calculatePrice.mockResolvedValue({ data: price });
    createBooking.mockRejectedValue({ code: "SLOT_ALREADY_BOOKED", message: "Slot taken" });
    setup();

    fireEvent.click(await bookBtn());
    expect(await screen.findByText(/người khác đặt mất/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Xác nhận đặt sân & cọc/ })).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: /Quay lại chọn khung giờ/ }));
    expect(await screen.findByText("Trang chọn khung giờ")).toBeTruthy();
  });

  it("409 có link tới lịch đặt của tôi", async () => {
    calculatePrice.mockResolvedValue({ data: price });
    createBooking.mockRejectedValue({ code: "SLOT_ALREADY_BOOKED", message: "Slot taken" });
    setup();

    fireEvent.click(await bookBtn());
    fireEvent.click(await screen.findByRole("link", { name: "Lịch đặt của tôi" }));
    expect(await screen.findByText("Trang lịch đặt")).toBeTruthy();
  });

  it("rời trang lúc đang gửi thì không bị kéo về màn giữ chỗ", async () => {
    calculatePrice.mockResolvedValue({ data: price });
    let resolveBooking;
    createBooking.mockReturnValue(new Promise((r) => { resolveBooking = r; }));
    setup();

    fireEvent.click(await bookBtn());
    fireEvent.click(screen.getByRole("button", { name: /Quay lại/ }));
    expect(await screen.findByText("Trang tìm sân")).toBeTruthy();

    await act(async () => { resolveBooking({ data: booked }); });
    expect(screen.getByText("Trang tìm sân")).toBeTruthy();
    expect(screen.queryByText("Giữ chỗ thành công!")).toBeNull();
  });

  it("đặt thành công thì hiện mã đơn và đếm ngược", async () => {
    calculatePrice.mockResolvedValue({ data: price });
    createBooking.mockResolvedValue({ data: booked });
    setup();

    fireEvent.click(await bookBtn());
    expect(await screen.findByText("Giữ chỗ thành công!")).toBeTruthy();
    expect(screen.getByText("#10")).toBeTruthy();
    expect(screen.getByText(/Hết hạn sau 0[45]:\d\d/)).toBeTruthy();
  });

  it("Back/Forward/F5 sau khi đã giữ chỗ thì chuyển tới đơn, không đặt lại", async () => {
    // MemoryRouter khởi tạo với kiểu POP, giống Back/Forward/F5
    setup({ bookedId: 10, booking: booked, priceData: price });

    expect(await screen.findByText("Trang chi tiết đơn")).toBeTruthy();
    expect(createBooking).not.toHaveBeenCalled();
    expect(calculatePrice).not.toHaveBeenCalled();
  });
});