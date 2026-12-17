import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import CourtDetailPage from "./CourtDetailPage";
import { getFacility, getFacilityServices } from "../../services/facilityService";
import { getFacilityReviews } from "../../services/reviewService";
import { getCourtSlots } from "../../services/courtService";
import { calculatePrice } from "../../services/bookingService";

// ─── Mock services ────────────────────────────────────────────
vi.mock("../../services/facilityService", () => ({
  getFacility:         vi.fn(),
  getFacilityServices: vi.fn(),
}));
vi.mock("../../services/reviewService", () => ({
  getFacilityReviews: vi.fn(),
}));
vi.mock("../../services/courtService", () => ({
  getCourtSlots: vi.fn(),
}));
vi.mock("../../services/bookingService", () => ({
  calculatePrice: vi.fn(),
}));

// ─── Mock SlotGrid (tránh render SVG / CSS phức tạp) ─────────
vi.mock("../../components/SlotGrid", () => ({
  default: ({ slots, selected, onToggle }) => (
    <div data-testid="slot-grid">
      {slots.map((s) => (
        <button
          key={s.time_slot_id}
          data-testid={`slot-${s.time_slot_id}`}
          aria-pressed={selected.includes(s.time_slot_id)}
          disabled={s.status.toLowerCase() !== "available"}
          onClick={() => onToggle(s.time_slot_id)}
        >
          {s.start_time}
        </button>
      ))}
    </div>
  ),
  SlotLegend: () => <div data-testid="slot-legend" />,
}));

// ─── Mock react-leaflet (không cần bản đồ trong test) ────────
vi.mock("react-leaflet", () => ({
  MapContainer: ({ children }) => <div data-testid="map">{children}</div>,
  TileLayer:    () => null,
  Marker:       ({ children }) => <div>{children}</div>,
  Popup:        ({ children }) => <div>{children}</div>,
}));

// ─── Dữ liệu mẫu ─────────────────────────────────────────────
const COURT_1 = { id: 10, name: "Sân 1", sport_id: 1, court_type: "Cầu lông", is_active: true, open_time: "06:00:00", close_time: "22:00:00" };
const COURT_2 = { id: 11, name: "Sân 2", sport_id: 1, court_type: "Cầu lông", is_active: true, open_time: "06:00:00", close_time: "22:00:00" };

const FACILITY = {
  id: 7,
  name: "Cơ sở A",
  address: "123 Lê Lợi",
  district: "Quận 1",
  city: "TP.HCM",
  open_time: "06:00:00",
  close_time: "22:00:00",
  description: "Mô tả cơ sở",
  latitude: 10.77,
  longitude: 106.7,
  avg_rating: 4.5,
  review_count: 12,
  courts: [COURT_1, COURT_2],
};

const SLOTS = [
  { time_slot_id: 1, start_time: "08:00:00", end_time: "09:00:00", base_price: 100000, status: "AVAILABLE" },
  { time_slot_id: 2, start_time: "09:00:00", end_time: "10:00:00", base_price: 100000, status: "AVAILABLE" },
  { time_slot_id: 3, start_time: "10:00:00", end_time: "11:00:00", base_price: 100000, status: "BOOKED" },
];

const REVIEWS = {
  data: [
    { id: 1, rating: 5, comment: "Sân rất tốt", created_at: "2026-12-01T10:00:00Z", reviewer_name: "Nguyễn A" },
    { id: 2, rating: 4, comment: null,           created_at: "2026-12-02T10:00:00Z", reviewer_name: "Trần B" },
  ],
  meta: { page: 1, limit: 10, total: 2, total_pages: 1 },
};

const PRICE = {
  pricing_summary: { grand_total_amount: 200000 },
};

// ─── Helpers ──────────────────────────────────────────────────
function mockDefaults() {
  getFacility.mockResolvedValue({ data: FACILITY });
  getFacilityServices.mockResolvedValue({ data: [] });
  getFacilityReviews.mockResolvedValue(REVIEWS);
  getCourtSlots.mockResolvedValue({ data: { slots: SLOTS } });
  calculatePrice.mockResolvedValue({ data: PRICE });
}

function setup({ facilityId = "7", initialState = undefined } = {}) {
  return render(
    <MemoryRouter initialEntries={[{ pathname: `/courts/${facilityId}`, state: initialState }]}>
      <Routes>
        <Route path="/courts/:id" element={<CourtDetailPage />} />
        <Route path="/booking/confirm" element={<p>Trang xác nhận</p>} />
        <Route path="/login"          element={<p>Trang đăng nhập</p>} />
      </Routes>
    </MemoryRouter>
  );
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-17T00:00:00Z"));
  localStorage.clear();
});
afterEach(() => {
  vi.useRealTimers();
  cleanup();
  vi.clearAllMocks();
});

// ─── Tests ────────────────────────────────────────────────────

describe("CourtDetailPage — tải dữ liệu", () => {
  it("hiển thị tên cơ sở sau khi tải xong", async () => {
    mockDefaults();
    setup();
    expect(await screen.findByRole("heading", { name: "Cơ sở A", level: 1 })).toBeTruthy();
  });

  it("hiển thị rating từ server (không tự tính)", async () => {
    mockDefaults();
    setup();
    await screen.findByRole("heading", { name: "Cơ sở A", level: 1 });
    expect(screen.getByText("4.5")).toBeTruthy();
    expect(screen.getByText("(12 đánh giá)")).toBeTruthy();
  });

  it("không hiện rating khi avg_rating là null", async () => {
    getFacility.mockResolvedValue({ data: { ...FACILITY, avg_rating: null, review_count: 0 } });
    getFacilityServices.mockResolvedValue({ data: [] });
    getFacilityReviews.mockResolvedValue({ ...REVIEWS, data: [], meta: { ...REVIEWS.meta, total: 0 } });
    getCourtSlots.mockResolvedValue({ data: { slots: [] } });
    setup();
    await screen.findByRole("heading", { name: "Cơ sở A", level: 1 });
    expect(screen.queryByText(/4\.5/)).toBeNull();
  });

  it("hiển thị lỗi khi getFacility thất bại", async () => {
    getFacility.mockRejectedValue({ message: "Không tìm thấy cơ sở." });
    getFacilityServices.mockResolvedValue({ data: [] });
    getFacilityReviews.mockResolvedValue(REVIEWS);
    setup();
    expect(await screen.findByText("Không tìm thấy cơ sở.")).toBeTruthy();
  });

  it("hiển thị danh sách sân con", async () => {
    mockDefaults();
    setup();
    await screen.findByRole("heading", { name: "Cơ sở A", level: 1 });
    expect(screen.getByRole("button", { name: /Sân 1/ })).toBeTruthy();
    expect(screen.getByRole("button", { name: /Sân 2/ })).toBeTruthy();
  });
});

describe("CourtDetailPage — tab Đặt sân", () => {
  it("tab Đặt sân active mặc định", async () => {
    mockDefaults();
    setup();
    await screen.findByRole("heading", { name: "Cơ sở A", level: 1 });
    expect(screen.getByRole("tab", { name: /Đặt sân/ })).toHaveAttribute("aria-selected", "true");
  });

  it("hiển thị SlotGrid sau khi tải slots", async () => {
    mockDefaults();
    setup();
    expect(await screen.findByTestId("slot-grid")).toBeTruthy();
  });

  it("hiển thị lỗi khi getCourtSlots thất bại", async () => {
    getFacility.mockResolvedValue({ data: FACILITY });
    getFacilityServices.mockResolvedValue({ data: [] });
    getFacilityReviews.mockResolvedValue(REVIEWS);
    getCourtSlots.mockRejectedValue({ message: "Lỗi tải lịch." });
    setup();
    expect(await screen.findByText("Lỗi tải lịch.")).toBeTruthy();
  });

  it("chọn slot → gọi calculatePrice", async () => {
    mockDefaults();
    setup();
    await screen.findByTestId("slot-grid");

    fireEvent.click(screen.getByTestId("slot-1")); // slot AVAILABLE
    expect(await screen.findByText("Đang tính giá...")).toBeTruthy();
    expect(calculatePrice).toHaveBeenCalledWith(
      expect.objectContaining({ court_id: COURT_1.id, time_slot_ids: [1] })
    );
  });

  it("hiển thị tổng tiền sau khi calculatePrice thành công", async () => {
    mockDefaults();
    setup();
    await screen.findByTestId("slot-grid");

    fireEvent.click(screen.getByTestId("slot-1"));
    expect(await screen.findByText(/200/)).toBeTruthy(); // 200,000 VND
  });

  it("chưa đăng nhập + bấm Đăng nhập → chuyển tới /login", async () => {
    mockDefaults();
    calculatePrice.mockRejectedValue({ status: 401, code: "AUTH_MISSING_TOKEN" });
    setup();
    await screen.findByTestId("slot-grid");

    fireEvent.click(screen.getByTestId("slot-1"));
    const loginBtn = await screen.findByRole("button", { name: "Đăng nhập" });
    fireEvent.click(loginBtn);
    expect(await screen.findByText("Trang đăng nhập")).toBeTruthy();
  });

  it("đã đăng nhập + bấm Tiếp tục → chuyển tới /booking/confirm", async () => {
    mockDefaults();
    localStorage.setItem("access_token", "fake-token");
    setup();
    await screen.findByTestId("slot-grid");

    fireEvent.click(screen.getByTestId("slot-1"));
    const btn = await screen.findByRole("button", { name: /Tiếp tục/ });
    fireEvent.click(btn);
    expect(await screen.findByText("Trang xác nhận")).toBeTruthy();
  });

  it("calculatePrice lỗi thực sự → nút Tiếp tục disabled, hiện thông báo lỗi", async () => {
    mockDefaults();
    calculatePrice.mockRejectedValue({ message: "Lỗi mạng." });
    localStorage.setItem("access_token", "fake-token");
    setup();
    await screen.findByTestId("slot-grid");

    fireEvent.click(screen.getByTestId("slot-1"));
    expect(await screen.findByText(/Không tính được giá/)).toBeTruthy();
    expect(screen.getByRole("button", { name: /Tiếp tục/ })).toBeDisabled();
  });
});

describe("CourtDetailPage — tab Đánh giá", () => {
  it("bấm tab Đánh giá → hiện danh sách review", async () => {
    mockDefaults();
    setup();
    await screen.findByRole("heading", { name: "Cơ sở A", level: 1 });
    fireEvent.click(screen.getByRole("tab", { name: /Đánh giá/ }));
    expect(await screen.findByText("Sân rất tốt")).toBeTruthy();
    expect(screen.getByText("Nguyễn A")).toBeTruthy();
  });

  it("review không có comment thì không render đoạn comment", async () => {
    mockDefaults();
    setup();
    await screen.findByRole("heading", { name: "Cơ sở A", level: 1 });
    fireEvent.click(screen.getByRole("tab", { name: /Đánh giá/ }));
    await screen.findByText("Nguyễn A");
    expect(screen.queryByText("null")).toBeNull();
  });

  it("hiện 'Chưa có đánh giá nào' khi danh sách rỗng", async () => {
    getFacility.mockResolvedValue({ data: { ...FACILITY, avg_rating: null, review_count: 0 } });
    getFacilityServices.mockResolvedValue({ data: [] });
    getFacilityReviews.mockResolvedValue({ data: [], meta: { page: 1, limit: 10, total: 0, total_pages: 0 } });
    getCourtSlots.mockResolvedValue({ data: { slots: [] } });
    setup();
    await screen.findByRole("heading", { name: "Cơ sở A", level: 1 });
    fireEvent.click(screen.getByRole("tab", { name: /Đánh giá/ }));
    expect(await screen.findByText("Chưa có đánh giá nào.")).toBeTruthy();
  });

  it("số lượng review hiển thị trên tab", async () => {
    mockDefaults();
    setup();
    await screen.findByRole("heading", { name: "Cơ sở A", level: 1 });
    // review_count = 12 từ facility response
    expect(screen.getByRole("tab", { name: /Đánh giá/ }).textContent).toContain("12");
  });

  it("hiện lỗi khi getFacilityReviews thất bại", async () => {
    getFacility.mockResolvedValue({ data: FACILITY });
    getFacilityServices.mockResolvedValue({ data: [] });
    getFacilityReviews.mockResolvedValue(REVIEWS); // load ban đầu OK
    getCourtSlots.mockResolvedValue({ data: { slots: [] } });
    setup();
    await screen.findByRole("heading", { name: "Cơ sở A", level: 1 });

    // Lần gọi thứ 2 (khi switch tab) thất bại
    getFacilityReviews.mockRejectedValue({ message: "Lỗi tải đánh giá." });
    fireEvent.click(screen.getByRole("tab", { name: /Đánh giá/ }));
    expect(await screen.findByText(/Không tải được đánh giá/)).toBeTruthy();
  });
});
