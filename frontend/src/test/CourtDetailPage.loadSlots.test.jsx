/**
 * Test: loadSlots trong CourtDetailPage không ghi đè lưới
 * bằng phản hồi cũ, kể cả khi phản hồi cũ bị lỗi.
 *
 * Kịch bản cần kiểm:
 *  A) Đổi sân nhanh: request sân-1 trả về SAU request sân-2 → trạng thái lỗi/dữ liệu cũ không ghi đè.
 *  B) Đổi ngày nhanh: request ngày-1 trả về SAU request ngày-2 → tương tự.
 *  C) Request cũ bị lỗi trả về SAU request mới thành công → alert lỗi không xuất hiện.
 */

import { render, screen, waitFor, act } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import CourtDetailPage from "../pages/customer/CourtDetailPage";

// ── Mock services ────────────────────────────────────────────────
vi.mock("../services/facilityService", () => ({
  getFacility:         vi.fn(),
  getFacilityServices: vi.fn(),
}));

vi.mock("../services/courtService", () => ({
  getCourtSlots: vi.fn(),
  getCourt:      vi.fn(), // dùng bởi CourtPhotos
}));

vi.mock("../services/reviewService", () => ({
  getFacilityReviews: vi.fn(),
}));

vi.mock("../services/bookingService", () => ({
  calculatePrice: vi.fn(),
}));

// ── Mock react-leaflet (jsdom không có canvas/WebGL) ─────────────
vi.mock("react-leaflet", () => ({
  MapContainer: () => <div data-testid="map" />,
  TileLayer:    () => null,
  Marker:       () => null,
  Popup:        () => null,
}));
vi.mock("leaflet", () => ({
  default: { Icon: { Default: { prototype: {}, mergeOptions: vi.fn() } } },
  Icon: { Default: { prototype: {}, mergeOptions: vi.fn() } },
}));

import { getFacility, getFacilityServices } from "../services/facilityService";
import { getCourtSlots, getCourt } from "../services/courtService";

// ── Dữ liệu mẫu ─────────────────────────────────────────────────
const COURT_1 = { id: 1, name: "Sân 1", court_type: "5 người", is_active: true, photos: [] };
const COURT_2 = { id: 2, name: "Sân 2", court_type: "7 người", is_active: true, photos: [] };

const FACILITY = {
  id: 10,
  name: "Cơ sở A",
  address: "123 Lê Lợi",
  district: "Quận 1",
  city: "HCM",
  open_time: "06:00",
  close_time: "22:00",
  avg_rating: null,
  review_count: 0,
  courts: [COURT_1, COURT_2],
  photos: [],
};

function makeSlots(courtId, start = "08:00", end = "09:00") {
  return [
    {
      time_slot_id: courtId * 100 + 1,
      start_time: `${start}:00`,
      end_time:   `${end}:00`,
      base_price: 100000,
      status: "AVAILABLE",
    },
  ];
}

// ── Render helper ────────────────────────────────────────────────
function renderPage() {
  return render(
    <MemoryRouter initialEntries={["/courts/10"]}>
      <Routes>
        <Route path="/courts/:id" element={<CourtDetailPage />} />
      </Routes>
    </MemoryRouter>
  );
}

// ── Setup / Teardown ─────────────────────────────────────────────
beforeEach(() => {
  getFacility.mockResolvedValue({ data: FACILITY });
  getFacilityServices.mockResolvedValue({ data: [] });
  getCourt.mockResolvedValue({ data: { photos: [] } });
  localStorage.removeItem("access_token");
});

afterEach(() => {
  vi.restoreAllMocks();
});

// ─────────────────────────────────────────────────────────────────
//  Kịch bản A: đổi sân nhanh — request sân-1 trả về SAU request sân-2
// ─────────────────────────────────────────────────────────────────
describe("loadSlots — race condition khi đổi sân", () => {
  it("request sân-1 resolve muộn không ghi đè trạng thái của sân-2", async () => {
    // Lần gọi đầu (sân 1, khi mount): bị giữ lại
    // Lần gọi thứ hai (sân 2, sau click): resolve ngay
    let resolveSlots1;
    const promiseSlots1 = new Promise((res) => { resolveSlots1 = res; });
    getCourtSlots
      .mockReturnValueOnce(promiseSlots1)
      .mockResolvedValueOnce({ data: { slots: makeSlots(2, "15:00", "16:00") } });

    renderPage();

    // Chờ component load facility và render chip sân
    const court2Btn = await screen.findByRole("button", { name: /Sân 2/ });

    // Request sân-1 vẫn đang pending; click sang sân 2
    await userEvent.click(court2Btn);

    // Chờ request sân-2 xong (lần gọi thứ hai)
    await waitFor(() => expect(getCourtSlots).toHaveBeenCalledTimes(2));

    // Bây giờ trả lời muộn cho request sân-1 — không được ghi đè trạng thái
    await act(async () => {
      resolveSlots1({ data: { slots: makeSlots(1) } });
    });

    expect(screen.getByRole("button", { name: /^15:00/ })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^08:00/ })).toBeNull();

    // Lần gọi thứ hai đúng là với court_id = 2
    expect(getCourtSlots).toHaveBeenNthCalledWith(2, 2, expect.any(String));

    // Chip sân 2 vẫn hiển thị bình thường
    expect(screen.getByRole("button", { name: /Sân 2/ })).toBeInTheDocument();
  });
});

// ─────────────────────────────────────────────────────────────────
//  Kịch bản B: đổi ngày nhanh — request ngày-1 trả về SAU request ngày-2
// ─────────────────────────────────────────────────────────────────
describe("loadSlots — race condition khi đổi ngày", () => {
  it("request ngày-1 resolve muộn không ghi đè trạng thái của ngày-2", async () => {
    // Lần 1 (ngày hôm nay, mount): bị giữ lại
    // Lần 2 (ngày mai, sau click tab ngày): resolve ngay
    let resolveDay1;
    const promiseDay1 = new Promise((res) => { resolveDay1 = res; });
    getCourtSlots
      .mockReturnValueOnce(promiseDay1)
      .mockResolvedValueOnce({ data: { slots: makeSlots(1, "15:00", "16:00") } });

    renderPage();

    // Chờ DayStrip xuất hiện; nút có role="tab" và aria-selected
    // Nút đầu là "Hôm nay" (selected), nút thứ hai là ngày mai
    const dayTabs = await screen.findAllByRole("tab", {
      // lọc tab của DayStrip (có text chứa "Th" cho tháng), không lọc tab Đặt sân / Đánh giá
      name: (name) => /T[2-7]|CN|Hôm nay/.test(name),
    });
    expect(dayTabs.length).toBeGreaterThanOrEqual(2);

    // Click ngày mai (index 1)
    await userEvent.click(dayTabs[1]);

    // Chờ request ngày-2 xong
    await waitFor(() => expect(getCourtSlots).toHaveBeenCalledTimes(2));

    // Trả lời muộn cho request ngày-1
    await act(async () => {
      resolveDay1({ data: { slots: makeSlots(1) } });
    });

    expect(screen.getByRole("button", { name: /^15:00/ })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^08:00/ })).toBeNull();

    // Lần gọi thứ hai dùng date khác (ngày mai)
    const [, secondDate] = getCourtSlots.mock.calls[1];
    const [, firstDate]  = getCourtSlots.mock.calls[0];
    expect(secondDate).not.toBe(firstDate);
  });
});

// ─────────────────────────────────────────────────────────────────
//  Kịch bản C: request cũ lỗi trả về SAU request mới thành công
// ─────────────────────────────────────────────────────────────────
describe("loadSlots — request cũ lỗi không ghi đè lưới", () => {
  it("lỗi từ request sân-1 không làm xuất hiện alert sau khi sân-2 đã load xong", async () => {
    // Lần 1 (sân 1): sẽ reject sau
    // Lần 2 (sân 2): resolve ngay
    let rejectOld;
    const promiseOld = new Promise((_, rej) => { rejectOld = rej; });
    getCourtSlots
      .mockReturnValueOnce(promiseOld)
      .mockResolvedValueOnce({ data: { slots: makeSlots(2) } });

    renderPage();

    const court2Btn = await screen.findByRole("button", { name: /Sân 2/ });

    // Click sang sân 2 → request sân-2 resolve ngay
    await userEvent.click(court2Btn);

    await waitFor(() => expect(getCourtSlots).toHaveBeenCalledTimes(2));

    // Reject request sân-1 (cũ)
    await act(async () => {
      rejectOld(new Error("timeout"));
    });

    // Không có alert lỗi (lỗi từ request cũ bị bỏ qua)
    expect(screen.queryByRole("alert")).toBeNull();

    // Chip sân 2 vẫn hiển thị
    expect(screen.getByRole("button", { name: /Sân 2/ })).toBeInTheDocument();
  });
});
// ─────────────────────────────────────────────────────────────────
//  Tự chọn sân khi load facility: không bao giờ chọn sân tạm ngưng.
//  Backend trả cả sân is_active=false cho chủ cơ sở, còn
//  GET /courts/{id}/slots trả 404 COURT_NOT_FOUND cho sân tạm ngưng,
//  nên trang phải chọn sân active và không gọi /slots cho sân ngưng.
// ─────────────────────────────────────────────────────────────────
describe("tự chọn sân — không chọn sân tạm ngưng", () => {
  const COURT_INACTIVE_FIRST = { ...COURT_1, name: "Sân ngưng", is_active: false };
  const COURT_ACTIVE_SECOND  = { ...COURT_2, name: "Sân chạy", is_active: true };

  it("có cả sân inactive đứng trước: tự chọn sân active và chỉ gọi /slots cho sân đó", async () => {
    getFacility.mockResolvedValue({
      data: { ...FACILITY, courts: [COURT_INACTIVE_FIRST, COURT_ACTIVE_SECOND] },
    });
    getCourtSlots.mockResolvedValue({ data: { slots: makeSlots(2) } });

    renderPage();

    // Chờ trang hiện chip sân active đã được chọn
    const activeChip = await screen.findByRole("button", { name: /Sân chạy/ });
    expect(activeChip).toHaveClass("on");

    // /slots được gọi cho sân active (id 2), không bao giờ cho sân ngưng (id 1)
    await waitFor(() => expect(getCourtSlots).toHaveBeenCalled());
    expect(getCourtSlots).toHaveBeenCalledWith(2, expect.any(String));
    for (const call of getCourtSlots.mock.calls) {
      expect(call[0]).not.toBe(1);
    }
  });

  it("mọi sân đều tạm ngưng: hiện thông báo, không gọi API khung giờ", async () => {
    getFacility.mockResolvedValue({
      data: {
        ...FACILITY,
        courts: [COURT_INACTIVE_FIRST, { ...COURT_ACTIVE_SECOND, is_active: false }],
      },
    });

    renderPage();

    expect(await screen.findByText("Các sân của cơ sở đang tạm ngưng.")).toBeInTheDocument();

    // Không có request khung giờ (tránh 404 COURT_NOT_FOUND) và không có alert lỗi
    expect(getCourtSlots).not.toHaveBeenCalled();
    expect(screen.queryByRole("alert")).toBeNull();
  });
});
