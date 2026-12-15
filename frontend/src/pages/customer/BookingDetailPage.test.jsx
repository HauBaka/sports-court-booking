import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import BookingDetailPage from "./BookingDetailPage";
import { getBookingDetail, getCancelPreview, cancelBooking, submitReview } from "../../services/bookingService";
import { UserProvider } from "../../context/UserContext";
import { RoleProvider } from "../../context/RoleContext";
import { getMe } from "../../services/authService";

vi.mock("../../services/bookingService", () => ({
  getBookingDetail:  vi.fn(),
  getCancelPreview:  vi.fn(),
  cancelBooking:     vi.fn(),
  submitReview:      vi.fn(),
}));
vi.mock("../../services/authService", () => ({ getMe: vi.fn() }));

// ─── Helpers ──────────────────────────────────────────────────

const FUTURE = "2027-06-01T02:00:00Z"; // 09:00 VN — chắc chắn tương lai
const PAST   = "2020-01-01T02:00:00Z"; // quá khứ

const bkDetail = (over = {}) => ({
  data: {
    id: 7,
    facility_name: "Sân Test",
    court_name: "Sân 1",
    play_date: "2027-06-01",
    start_at: FUTURE,
    status: "DEPOSITED",
    slots: [{ time_slot_id: 1, start_time: "09:00:00", end_time: "10:00:00", base_price: 100000, multiplier: 1, final_price: 100000 }],
    services: [],
    pricing_summary: { subtotal: 100000, service_total: 0, total_amount: 100000, deposit_amount: 30000, remaining_amount_due_at_court: 70000 },
    hold_expires_at: null,
    cancel_reason: null,
    ...over,
  },
});

const preview = (over = {}) => ({
  data: {
    booking_id: 7,
    deposit_amount_paid: 30000,
    cancellation_evaluation: { hours_until_start: 30, rule_matched: "QĐ5.1", refund_percentage: 80, penalty_percentage: 20 },
    financial_result: { refund_amount_to_player: 24000, penalty_amount_to_facility: 6000, customer_display_message: "Hoàn 80% cọc." },
    ...over,
  },
});

function setup(id = "7") {
  getMe.mockResolvedValue({ data: { id: 1, name: "User", role: "customer", wallet: { balance: 100000 } } });
  return render(
    <MemoryRouter initialEntries={[`/bookings/${id}`]}>
      <RoleProvider>
        <UserProvider>
          <Routes>
            <Route path="/bookings/:id" element={<BookingDetailPage />} />
          </Routes>
        </UserProvider>
      </RoleProvider>
    </MemoryRouter>
  );
}

// Cố định "hôm nay" để ngày 2027 trong dữ liệu mẫu luôn là tương lai
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-01T00:00:00Z"));
});
afterEach(() => { vi.useRealTimers(); });

// ─── Tests ────────────────────────────────────────────────────

describe("BookingDetailPage — nút hủy", () => {
  afterEach(() => { cleanup(); vi.clearAllMocks(); });

  it("hiện nút hủy với DEPOSITED chưa tới giờ", async () => {
    getBookingDetail.mockResolvedValue(bkDetail({ status: "DEPOSITED", start_at: FUTURE }));
    setup();
    expect(await screen.findByRole("button", { name: /Hủy đặt sân/ })).toBeTruthy();
  });

  it("hiện nút hủy với PENDING_DEPOSIT chưa tới giờ", async () => {
    getBookingDetail.mockResolvedValue(bkDetail({ status: "PENDING_DEPOSIT", start_at: FUTURE }));
    setup();
    expect(await screen.findByRole("button", { name: /Hủy đặt sân/ })).toBeTruthy();
  });

  it("ẩn nút hủy với COMPLETED", async () => {
    getBookingDetail.mockResolvedValue(bkDetail({ status: "COMPLETED", start_at: PAST }));
    setup();
    await screen.findByText("Sân Test");
    expect(screen.queryByRole("button", { name: /Hủy đặt sân/ })).toBeNull();
  });

  it("ẩn nút hủy với CANCELLED", async () => {
    getBookingDetail.mockResolvedValue(bkDetail({ status: "CANCELLED", start_at: FUTURE }));
    setup();
    await screen.findByText("Sân Test");
    expect(screen.queryByRole("button", { name: /Hủy đặt sân/ })).toBeNull();
  });

  it("ẩn nút hủy khi đã tới giờ chơi dù DEPOSITED", async () => {
    getBookingDetail.mockResolvedValue(bkDetail({ status: "DEPOSITED", start_at: PAST }));
    setup();
    await screen.findByText("Sân Test");
    expect(screen.queryByRole("button", { name: /Hủy đặt sân/ })).toBeNull();
  });
});

describe("BookingDetailPage — modal hủy khi preview lỗi", () => {
  afterEach(() => { cleanup(); vi.clearAllMocks(); });

  it("hiện err.message khi cancel-preview lỗi", async () => {
    getBookingDetail.mockResolvedValue(bkDetail({ status: "DEPOSITED", start_at: FUTURE }));
    getCancelPreview.mockRejectedValue({ message: "CANNOT_CANCEL_BOOKING: đã tới giờ chơi." });
    setup();

    fireEvent.click(await screen.findByRole("button", { name: /Hủy đặt sân/ }));
    expect(await screen.findByText(/CANNOT_CANCEL_BOOKING/)).toBeTruthy();
  });

  it("khóa nút Xác nhận hủy khi preview lỗi", async () => {
    getBookingDetail.mockResolvedValue(bkDetail({ status: "DEPOSITED", start_at: FUTURE }));
    getCancelPreview.mockRejectedValue({ message: "Lỗi preview." });
    setup();

    fireEvent.click(await screen.findByRole("button", { name: /Hủy đặt sân/ }));
    await screen.findByText("Lỗi preview.");

    const confirmBtn = screen.getByRole("button", { name: /Xác nhận hủy/ });
    expect(confirmBtn.disabled).toBe(true);
  });

  it("không gọi cancelBooking khi preview lỗi dù nhập lý do", async () => {
    getBookingDetail.mockResolvedValue(bkDetail({ status: "DEPOSITED", start_at: FUTURE }));
    getCancelPreview.mockRejectedValue({ message: "Lỗi." });
    setup();

    fireEvent.click(await screen.findByRole("button", { name: /Hủy đặt sân/ }));
    await screen.findByText("Lỗi.");

    // Nút bị disabled nên cancelBooking không được gọi dù có lý do
    expect(cancelBooking).not.toHaveBeenCalled();
  });

  it("hiện thông tin hoàn cọc từ preview khi thành công", async () => {
    getBookingDetail.mockResolvedValue(bkDetail({ status: "DEPOSITED", start_at: FUTURE }));
    getCancelPreview.mockResolvedValue(preview());
    setup();

    fireEvent.click(await screen.findByRole("button", { name: /Hủy đặt sân/ }));
    expect(await screen.findByText("Hoàn 80%")).toBeTruthy();
    expect(screen.getByText("Hoàn 80% cọc.")).toBeTruthy();
  });
});

// ─── Owner (SCB-334) ──────────────────────────────────────────

const fakeToken = (role) => `x.${btoa(JSON.stringify({ role }))}.y`;

function setupOwner() {
  localStorage.setItem("access_token", fakeToken("owner"));
  getMe.mockResolvedValue({ data: { id: 2, name: "Owner", role: "owner", wallet: { balance: 0 } } });
  return render(
    <MemoryRouter initialEntries={["/bookings/7"]}>
      <RoleProvider>
        <UserProvider>
          <Routes>
            <Route path="/bookings/:id" element={<BookingDetailPage />} />
          </Routes>
        </UserProvider>
      </RoleProvider>
    </MemoryRouter>
  );
}

describe("BookingDetailPage — owner", () => {
  afterEach(() => { cleanup(); vi.clearAllMocks(); localStorage.clear(); });

  it("owner hủy được đơn chính mình đặt", async () => {
    getBookingDetail.mockResolvedValue(bkDetail({ user_id: 2, status: "DEPOSITED", start_at: FUTURE }));
    getCancelPreview.mockResolvedValue(preview());
    setupOwner();

    fireEvent.click(await screen.findByRole("button", { name: /Hủy đặt sân/ }));
    expect(getCancelPreview).toHaveBeenCalledWith(7);
  });

  it("đơn của khách tại cơ sở mình: ẩn nút hủy, chỉ sang trang chủ sân", async () => {
    getBookingDetail.mockResolvedValue(bkDetail({ user_id: 5, status: "PENDING_DEPOSIT", start_at: FUTURE }));
    setupOwner();

    const link = await screen.findByRole("link", { name: /Xem ở trang chủ sân/ });
    expect(link.getAttribute("href")).toBe("/owner/bookings");
    expect(screen.queryByRole("button", { name: /Hủy đặt sân/ })).toBeNull();
    expect(screen.queryByRole("link", { name: /Đặt cọc ngay/ })).toBeNull();
  });
});

// ─── Review section ───────────────────────────────────────────

const bkCompleted = (over = {}) =>
  bkDetail({ status: "COMPLETED", start_at: PAST, review: null, ...over });

const mockReview = {
  id: 1,
  rating: 4,
  comment: "Sân sạch, ánh sáng tốt.",
  created_at: "2026-12-08T13:30:00Z",
};

describe("BookingDetailPage — form đánh giá (customer)", () => {
  afterEach(() => { cleanup(); vi.clearAllMocks(); });

  it("hiện form đánh giá khi COMPLETED và chưa đánh giá", async () => {
    getBookingDetail.mockResolvedValue(bkCompleted());
    setup();
    expect(await screen.findByRole("heading", { name: /Đánh giá buổi chơi/ })).toBeTruthy();
    expect(screen.getAllByRole("button", { name: /sao/ }).length).toBe(5);
    expect(screen.getByRole("button", { name: /Gửi đánh giá/ })).toBeTruthy();
  });

  it("nút Gửi bị disabled khi chưa chọn sao", async () => {
    getBookingDetail.mockResolvedValue(bkCompleted());
    setup();
    await screen.findByRole("heading", { name: /Đánh giá buổi chơi/ });
    const submitBtn = screen.getByRole("button", { name: /Gửi đánh giá/ });
    expect(submitBtn.disabled).toBe(true);
  });

  it("chọn sao rồi submit gọi submitReview đúng payload", async () => {
    getBookingDetail.mockResolvedValue(bkCompleted());
    submitReview.mockResolvedValue({ data: mockReview });
    setup();

    await screen.findByRole("heading", { name: /Đánh giá buổi chơi/ });

    // Chọn 4 sao
    fireEvent.click(screen.getByRole("button", { name: "4 sao" }));
    // Nhập nhận xét
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "Sân sạch, ánh sáng tốt." } });

    fireEvent.click(screen.getByRole("button", { name: /Gửi đánh giá/ }));

    await waitFor(() => expect(submitReview).toHaveBeenCalledWith(7, {
      rating: 4,
      comment: "Sân sạch, ánh sáng tốt.",
    }));
  });

  it("sau khi submit thành công, hiện nội dung đánh giá thay vì form", async () => {
    getBookingDetail.mockResolvedValue(bkCompleted());
    submitReview.mockResolvedValue({ data: mockReview });
    setup();

    await screen.findByRole("heading", { name: /Đánh giá buổi chơi/ });
    fireEvent.click(screen.getByRole("button", { name: "4 sao" }));
    fireEvent.click(screen.getByRole("button", { name: /Gửi đánh giá/ }));

    // Form ẩn, nội dung review hiện
    expect(await screen.findByRole("heading", { name: /Đánh giá của bạn/ })).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Gửi đánh giá/ })).toBeNull();
    expect(screen.getByText("Sân sạch, ánh sáng tốt.")).toBeTruthy();
  });

  it("comment rỗng sau trim được gửi là null", async () => {
    getBookingDetail.mockResolvedValue(bkCompleted());
    submitReview.mockResolvedValue({ data: { ...mockReview, comment: null } });
    setup();

    await screen.findByRole("heading", { name: /Đánh giá buổi chơi/ });
    fireEvent.click(screen.getByRole("button", { name: "5 sao" }));
    // Không nhập comment
    fireEvent.click(screen.getByRole("button", { name: /Gửi đánh giá/ }));

    await waitFor(() => expect(submitReview).toHaveBeenCalledWith(7, { rating: 5, comment: null }));
  });

  it("hiện đánh giá đã có, không hiện form", async () => {
    getBookingDetail.mockResolvedValue(bkCompleted({ review: mockReview }));
    setup();

    expect(await screen.findByRole("heading", { name: /Đánh giá của bạn/ })).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Gửi đánh giá/ })).toBeNull();
    expect(screen.getByText("Sân sạch, ánh sáng tốt.")).toBeTruthy();
  });

  it("lỗi REVIEW_ALREADY_EXISTS hiện thông báo rõ", async () => {
    getBookingDetail.mockResolvedValue(bkCompleted());
    submitReview.mockRejectedValue({ code: "REVIEW_ALREADY_EXISTS", message: "Đơn đã có đánh giá." });
    setup();

    await screen.findByRole("heading", { name: /Đánh giá buổi chơi/ });
    fireEvent.click(screen.getByRole("button", { name: "3 sao" }));
    fireEvent.click(screen.getByRole("button", { name: /Gửi đánh giá/ }));

    expect(await screen.findByText(/đã được đánh giá/i)).toBeTruthy();
  });

  it("lỗi server khác hiện thông báo lỗi chung", async () => {
    getBookingDetail.mockResolvedValue(bkCompleted());
    submitReview.mockRejectedValue({ code: "SERVER_ERROR", message: "Lỗi máy chủ." });
    setup();

    await screen.findByRole("heading", { name: /Đánh giá buổi chơi/ });
    fireEvent.click(screen.getByRole("button", { name: "2 sao" }));
    fireEvent.click(screen.getByRole("button", { name: /Gửi đánh giá/ }));

    expect(await screen.findByText("Lỗi máy chủ.")).toBeTruthy();
  });

  it("ẩn form khi đơn không phải COMPLETED", async () => {
    getBookingDetail.mockResolvedValue(bkDetail({ status: "DEPOSITED", start_at: FUTURE }));
    setup();
    await screen.findByText("Sân Test");
    expect(screen.queryByRole("heading", { name: /Đánh giá buổi chơi/ })).toBeNull();
    expect(screen.queryByRole("button", { name: /Gửi đánh giá/ })).toBeNull();
  });
});

describe("BookingDetailPage — form đánh giá (owner xem đơn khách)", () => {
  afterEach(() => { cleanup(); vi.clearAllMocks(); localStorage.clear(); });

  it("chủ sân xem đơn của khách (SCB-222) không thấy form đánh giá", async () => {
    // user_id: 5 (khách), owner id: 2 → isGuestAtMyFacility = true
    getBookingDetail.mockResolvedValue(bkCompleted({ user_id: 5, review: null }));
    setupOwner();

    // Chờ trang load xong (thấy link Xem ở trang chủ sân)
    await screen.findByRole("link", { name: /Xem ở trang chủ sân/ });
    expect(screen.queryByRole("heading", { name: /Đánh giá buổi chơi/ })).toBeNull();
    expect(screen.queryByRole("button", { name: /Gửi đánh giá/ })).toBeNull();
  });

  it("chủ sân xem đơn chính mình đặt (COMPLETED) thấy form", async () => {
    // user_id: 2 = owner id → isMine = true
    getBookingDetail.mockResolvedValue(bkCompleted({ user_id: 2, review: null }));
    setupOwner();

    expect(await screen.findByRole("heading", { name: /Đánh giá buổi chơi/ })).toBeTruthy();
  });
});
