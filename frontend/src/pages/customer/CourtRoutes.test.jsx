/**
 * Tests routing của courts dựa trên cấu trúc route thật trong App.jsx.
 *
 * Chiến lược:
 *  - Render App nhưng thay BrowserRouter bằng MemoryRouter để kiểm soát URL.
 *  - Mock page component KHÁC thành stub nhẹ; riêng CourtDetailPage dùng BẢN THẬT
 *    — chỉ mock các service (facility, court slots, calculate-price) và SlotGrid,
 *    để mọi thay đổi logic trong trang đều bị test phát hiện.
 *  - Mock getMe trả về null (không đăng nhập) hoặc user thật.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render, screen, fireEvent, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import App from "../../App";

// ── Mock BrowserRouter → MemoryRouter để kiểm soát initialEntries ──
// App tự dùng BrowserRouter bên trong; ta mock nó để inject MemoryRouter từ ngoài.
vi.mock("react-router-dom", async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual,
    BrowserRouter: ({ children }) => children,  // passthrough — MemoryRouter bọc ngoài
  };
});

// ── Mock authService ──
vi.mock("../../services/authService", () => ({
  getMe:   vi.fn(),
  logout:  vi.fn(),
}));

// ── Mock services mà CourtDetailPage (bản thật) gọi ──
vi.mock("../../services/facilityService", () => ({
  getFacility:         vi.fn(),
  getFacilityServices: vi.fn(),
}));
vi.mock("../../services/courtService", () => ({
  getCourtSlots: vi.fn(),
  getCourt:      vi.fn(() => Promise.resolve({ data: { photos: [] } })),
}));
vi.mock("../../services/bookingService", () => ({
  calculatePrice: vi.fn(),
  createBooking:  vi.fn(),
}));

// ── Mock SlotGrid: render mỗi slot thành một nút bấm được ──
vi.mock("../../components/SlotGrid", () => ({
  default: function StubSlotGrid({ slots, onToggle }) {
    return (
      <div>
        {slots.map((s) => (
          <button key={s.time_slot_id} type="button" onClick={() => onToggle(s.time_slot_id)}>
            slot-{s.time_slot_id}
          </button>
        ))}
      </div>
    );
  },
  SlotLegend: () => null,
}));

// ── Mock leaflet / react-leaflet để trang thật import được trong jsdom ──
vi.mock("leaflet", () => ({
  default: { Icon: { Default: { prototype: {}, mergeOptions: vi.fn() } } },
}));
vi.mock("react-leaflet", () => ({
  MapContainer: () => null,
  TileLayer:    () => null,
  Marker:       () => null,
  Popup:        () => null,
}));

// ── Mock page components KHÁC thành stub ──
vi.mock("../../pages/customer/FindCourtsPage",    () => ({ default: () => <p>STUB_FIND_COURTS</p> }));
vi.mock("../../pages/customer/BookingConfirmPage",() => ({ default: () => <p>STUB_BOOKING_CONFIRM</p> }));
vi.mock("../../pages/customer/DepositPage",       () => ({ default: () => <p>STUB_DEPOSIT</p> }));
vi.mock("../../pages/customer/MyBookingsPage",    () => ({ default: () => <p>STUB_MY_BOOKINGS</p> }));
vi.mock("../../pages/customer/BookingDetailPage", () => ({ default: () => <p>STUB_BOOKING_DETAIL</p> }));
vi.mock("../../pages/customer/TeamPostsPage",     () => ({ default: () => <p>STUB_TEAM_POSTS</p> }));

vi.mock("../../pages/owner/CourtDetailPage",   () => ({ default: () => <p>STUB_OWNER_COURT</p> }));
vi.mock("../../pages/owner/CourtEditPage",      () => ({ default: () => <p>STUB_OWNER_COURT_EDIT</p> }));
vi.mock("../../pages/owner/MyFacilitiesPage",   () => ({ default: () => <p>STUB_MY_FACILITIES</p> }));
vi.mock("../../pages/owner/FacilityCreatePage", () => ({ default: () => <p>STUB_FAC_CREATE</p> }));
vi.mock("../../pages/owner/FacilityDetailPage", () => ({ default: () => <p>STUB_FAC_DETAIL</p> }));
vi.mock("../../pages/owner/OwnerBookingsPage",  () => ({ default: () => <p>STUB_OWNER_BOOKINGS</p> }));
vi.mock("../../pages/owner/OwnerPricingPage",   () => ({ default: () => <p>STUB_OWNER_PRICING</p> }));
vi.mock("../../pages/owner/OwnerWalletPage",    () => ({ default: () => <p>STUB_OWNER_WALLET</p> }));
vi.mock("../../pages/admin/AdminTopupPage",     () => ({ default: () => <p>STUB_ADMIN_TOPUP</p> }));
vi.mock("../../pages/admin/AdminHolidaysPage",  () => ({ default: () => <p>STUB_ADMIN_HOLIDAYS</p> }));
vi.mock("../../pages/LoginPage",          () => ({
  default: function LoginStub() {
    const loc = ReactRouterDom.useLocation();
    const from = loc.state?.from ?? "none";
    const hasPayload = loc.state?.fromState ? "PAYLOAD" : "NOPAYLOAD";
    return <p>LOGIN:{from}:{hasPayload}</p>;
  },
}));
vi.mock("../../pages/RegisterPage",       () => ({ default: () => <p>STUB_REGISTER</p> }));
vi.mock("../../pages/ForgotPasswordPage", () => ({ default: () => <p>STUB_FORGOT</p> }));
vi.mock("../../pages/ProfilePage",        () => ({ default: () => <p>STUB_PROFILE</p> }));
vi.mock("../../pages/WalletPage",         () => ({ default: () => <p>STUB_WALLET</p> }));
vi.mock("../../pages/HealthCheckPage",    () => ({ default: () => <p>STUB_HEALTH</p> }));
vi.mock("../../pages/NotFoundPage",       () => ({ default: () => <p>STUB_NOT_FOUND</p> }));
vi.mock("../../pages/UnauthorizedPage",   () => ({ default: () => <p>STUB_UNAUTH</p> }));
vi.mock("../../pages/HomePage",           () => ({ default: () => <p>STUB_HOME</p> }));

// Lazy-import để mock đã được áp dụng
import * as ReactRouterDom from "react-router-dom";
import { getMe } from "../../services/authService";
import { getFacility, getFacilityServices } from "../../services/facilityService";
import { getCourt, getCourtSlots } from "../../services/courtService";
import { calculatePrice } from "../../services/bookingService";

// ── Dữ liệu mock cho trang chi tiết sân (bản thật) ──
function mockCourtData() {
  getFacility.mockResolvedValue({
    data: {
      id: 3,
      name: "Sân Test",
      address: "Địa chỉ mẫu",
      district: "Quận 1",
      city: "TP.HCM",
      open_time: "06:00:00",
      close_time: "22:00:00",
      description: "",
      latitude: null,
      longitude: null,
      courts: [
        { id: 101, name: "Sân 1", court_type: "Cầu lông", is_active: true },
        { id: 102, name: "Sân 2", court_type: "Cầu lông", is_active: true },
      ],
    },
  });
  getCourt.mockResolvedValue({ data: { photos: [] } });
  getFacilityServices.mockResolvedValue({
    data: [{ id: 7, name: "Nước suối", unit_price: 10000, unit: "chai" }],
  });
  getCourtSlots.mockResolvedValue({
    data: {
      slots: [
        { time_slot_id: 11, start_time: "08:00:00", end_time: "09:00:00", status: "available" },
        { time_slot_id: 12, start_time: "09:00:00", end_time: "10:00:00", status: "available" },
        { time_slot_id: 13, start_time: "10:00:00", end_time: "11:00:00", status: "booked" },
      ],
    },
  });
  calculatePrice.mockResolvedValue({
    data: { pricing_summary: { grand_total_amount: 120000 } },
  });
}

// ── Helpers ──
function renderAt(path) {
  render(
    <MemoryRouter initialEntries={[path]}>
      <App />
    </MemoryRouter>
  );
}

// Giả lập HomeRoute không gọi window.location.replace trong test
vi.mock("../../components/HomeRoute", () => ({
  default: () => <p>STUB_HOME_ROUTE</p>,
}));

describe("App routing — courts public", () => {
  beforeEach(() => {
    getMe.mockResolvedValue({ data: null });
    mockCourtData();
  });
  afterEach(() => {
    cleanup();
    localStorage.clear();
    sessionStorage.clear();
    vi.clearAllMocks();
  });

  it("/courts hiện cho khách chưa đăng nhập, không redirect", async () => {
    renderAt("/courts");
    expect(await screen.findByText("STUB_FIND_COURTS")).toBeTruthy();
    expect(screen.queryByText(/LOGIN:/)).toBeNull();
  });

  it("/courts/:id hiện cho khách chưa đăng nhập, không redirect", async () => {
    renderAt("/courts/42");
    // Trang chi tiết sân THẬT load facility qua service mock
    expect(await screen.findByText("Sân Test")).toBeTruthy();
    expect(screen.queryByText(/LOGIN:/)).toBeNull();
  });

  it("API ảnh sân con lỗi thì lưới khung giờ vẫn dùng được", async () => {
    getCourt.mockRejectedValueOnce(new Error("500"));
    renderAt("/courts/42");
    expect(await screen.findByText("slot-11")).toBeTruthy();
    expect(getCourt).toHaveBeenCalledWith(101);
  });

  it("chọn sân con thì hiện ảnh của đúng sân đó, sân chưa có ảnh thì dùng ảnh cơ sở", async () => {
    const photo = (id, url) => ({ id, url, is_primary: true, sort_order: 0 });
    getFacility.mockResolvedValue({
      data: {
        id: 3, name: "Sân Test", address: "Địa chỉ mẫu", open_time: "06:00:00", close_time: "22:00:00",
        latitude: null, longitude: null,
        photos: [photo(1, "anh-co-so.jpg")],
        courts: [
          { id: 101, name: "Sân 1", court_type: "Cầu lông", is_active: true },
          { id: 102, name: "Sân 2", court_type: "Cầu lông", is_active: true },
          { id: 103, name: "Sân 3", court_type: "Cầu lông", is_active: true },
        ],
      },
    });
    let resolve102;
    getCourt.mockImplementation((id) => {
      if (id === 101) return Promise.resolve({ data: { photos: [photo(11, "anh-san-1.jpg")] } });
      if (id === 102) return new Promise((ok) => { resolve102 = ok; });
      return Promise.resolve({ data: { photos: [] } });
    });

    renderAt("/courts/42");
    const board = await screen.findByRole("region", { name: "Chọn sân và khung giờ" });
    const courtImg = () => board.querySelector(".gallery__main img")?.getAttribute("src") ?? null;

    // Gallery cơ sở ở đầu trang, ngoài khối chọn sân
    const facilityMain = screen.getByRole("button", { name: "Xem lớn ảnh Sân Test" });
    expect(board.contains(facilityMain)).toBe(false);
    expect(facilityMain.querySelector("img")).toHaveAttribute("src", "anh-co-so.jpg");

    await waitFor(() => expect(courtImg()).toBe("anh-san-1.jpg"));

    // Sân 2 đang tải: không được còn ảnh của sân 1
    fireEvent.click(within(board).getByRole("button", { name: /^Sân 2/ }));
    expect(getCourt).toHaveBeenLastCalledWith(102);
    expect(courtImg()).toBeNull();
    await act(async () => resolve102({ data: { photos: [photo(21, "anh-san-2.jpg")] } }));
    expect(courtImg()).toBe("anh-san-2.jpg");

    // Sân 3 chưa có ảnh: dùng ảnh cơ sở và ghi rõ
    fireEvent.click(within(board).getByRole("button", { name: /^Sân 3/ }));
    await waitFor(() => expect(courtImg()).toBe("anh-co-so.jpg"));
    expect(within(board).getByText("Ảnh cơ sở · sân chưa có ảnh riêng")).toBeInTheDocument();

    // Quay lại sân 1 thì lại đúng ảnh sân 1
    fireEvent.click(within(board).getByRole("button", { name: /^Sân 1/ }));
    await waitFor(() => expect(courtImg()).toBe("anh-san-1.jpg"));
  });

  it("/courts hiện cho người đã đăng nhập", async () => {
    localStorage.setItem("access_token", "tok");
    getMe.mockResolvedValue({ data: { id: 1, role: "customer" } });
    renderAt("/courts");
    expect(await screen.findByText("STUB_FIND_COURTS")).toBeTruthy();
  });

  it("/courts/:id hiện cho người đã đăng nhập", async () => {
    localStorage.setItem("access_token", "tok");
    getMe.mockResolvedValue({ data: { id: 1, role: "customer" } });
    renderAt("/courts/5");
    expect(await screen.findByText("Sân Test")).toBeTruthy();
  });
});

describe("App routing — booking routes yêu cầu đăng nhập", () => {
  beforeEach(() => {
    getMe.mockResolvedValue({ data: null });
  });
  afterEach(() => {
    cleanup();
    localStorage.clear();
    sessionStorage.clear();
    vi.clearAllMocks();
  });

  it("/booking/confirm chưa đăng nhập → redirect /login với state.from", async () => {
    renderAt("/booking/confirm");
    expect(await screen.findByText("LOGIN:/booking/confirm:NOPAYLOAD")).toBeTruthy();
    expect(screen.queryByText("STUB_BOOKING_CONFIRM")).toBeNull();
  });

  it("/bookings chưa đăng nhập → redirect /login với state.from", async () => {
    renderAt("/bookings");
    expect(await screen.findByText("LOGIN:/bookings:NOPAYLOAD")).toBeTruthy();
    expect(screen.queryByText("STUB_MY_BOOKINGS")).toBeNull();
  });

  it("/bookings/:id chưa đăng nhập → redirect /login với state.from đúng", async () => {
    renderAt("/bookings/99");
    expect(await screen.findByText("LOGIN:/bookings/99:NOPAYLOAD")).toBeTruthy();
    expect(screen.queryByText("STUB_BOOKING_DETAIL")).toBeNull();
  });

  it("/bookings/:id/deposit chưa đăng nhập → redirect /login với state.from", async () => {
    renderAt("/bookings/99/deposit");
    expect(await screen.findByText("LOGIN:/bookings/99/deposit:NOPAYLOAD")).toBeTruthy();
    expect(screen.queryByText("STUB_DEPOSIT")).toBeNull();
  });

  it("/booking/confirm hiện cho người đã đăng nhập", async () => {
    localStorage.setItem("access_token", "tok");
    getMe.mockResolvedValue({ data: { id: 1, role: "customer" } });
    renderAt("/booking/confirm");
    expect(await screen.findByText("STUB_BOOKING_CONFIRM")).toBeTruthy();
    expect(screen.queryByText(/LOGIN:/)).toBeNull();
  });

  it("/bookings hiện cho người đã đăng nhập", async () => {
    localStorage.setItem("access_token", "tok");
    getMe.mockResolvedValue({ data: { id: 1, role: "customer" } });
    renderAt("/bookings");
    expect(await screen.findByText("STUB_MY_BOOKINGS")).toBeTruthy();
    expect(screen.queryByText(/LOGIN:/)).toBeNull();
  });

  it("/bookings/:id hiện cho người đã đăng nhập", async () => {
    localStorage.setItem("access_token", "tok");
    getMe.mockResolvedValue({ data: { id: 1, role: "customer" } });
    renderAt("/bookings/99");
    expect(await screen.findByText("STUB_BOOKING_DETAIL")).toBeTruthy();
    expect(screen.queryByText(/LOGIN:/)).toBeNull();
  });
});

describe("App routing — booking routes kiểm tra vai trò", () => {
  afterEach(() => {
    cleanup();
    localStorage.clear();
    sessionStorage.clear();
    vi.clearAllMocks();
  });

  it("owner vào /bookings → hiện trang", async () => {
    localStorage.setItem("access_token", "tok");
    getMe.mockResolvedValue({ data: { id: 2, role: "owner" } });
    renderAt("/bookings");
    expect(await screen.findByText("STUB_MY_BOOKINGS")).toBeTruthy();
    expect(screen.queryByText("STUB_UNAUTH")).toBeNull();
  });

  it("admin vào /bookings → redirect /unauthorized", async () => {
    localStorage.setItem("access_token", "tok");
    getMe.mockResolvedValue({ data: { id: 3, role: "admin" } });
    renderAt("/bookings");
    expect(await screen.findByText("STUB_UNAUTH")).toBeTruthy();
    expect(screen.queryByText("STUB_MY_BOOKINGS")).toBeNull();
  });

  it("admin vào /booking/confirm → redirect /unauthorized", async () => {
    localStorage.setItem("access_token", "tok");
    getMe.mockResolvedValue({ data: { id: 3, role: "admin" } });
    renderAt("/booking/confirm");
    expect(await screen.findByText("STUB_UNAUTH")).toBeTruthy();
    expect(screen.queryByText("STUB_BOOKING_CONFIRM")).toBeNull();
  });

  it("admin vào /bookings/:id → redirect /unauthorized", async () => {
    localStorage.setItem("access_token", "tok");
    getMe.mockResolvedValue({ data: { id: 3, role: "admin" } });
    renderAt("/bookings/99");
    expect(await screen.findByText("STUB_UNAUTH")).toBeTruthy();
    expect(screen.queryByText("STUB_BOOKING_DETAIL")).toBeNull();
  });

  it("admin vào /bookings/:id/deposit → redirect /unauthorized", async () => {
    localStorage.setItem("access_token", "tok");
    getMe.mockResolvedValue({ data: { id: 3, role: "admin" } });
    renderAt("/bookings/99/deposit");
    expect(await screen.findByText("STUB_UNAUTH")).toBeTruthy();
    expect(screen.queryByText("STUB_DEPOSIT")).toBeNull();
  });
});

describe("App routing — CourtDetailPage (bản thật): khách bấm khung giờ", () => {
  beforeEach(() => {
    getMe.mockResolvedValue({ data: null });
    mockCourtData();
  });
  afterEach(() => {
    cleanup();
    localStorage.clear();
    sessionStorage.clear();
    vi.clearAllMocks();
  });

  /** Vào /courts/3, đợi trang thật load xong facility + slots. */
  async function openCourtDetail() {
    renderAt("/courts/3");
    await screen.findByText("Sân Test");
    await screen.findByText("slot-11");
  }

  it("bấm slot khi chưa đăng nhập → hiện 'Đăng nhập để xem tổng tiền', không gọi calculatePrice", async () => {
    await openCourtDetail();

    fireEvent.click(screen.getByText("slot-11"));

    expect(await screen.findByText("để xem tổng tiền")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Đăng nhập" })).toBeTruthy();
    // Vẫn còn ở trang chi tiết sân, chưa bị đẩy sang /login
    expect(screen.queryByText(/LOGIN:/)).toBeNull();
    // Chưa có token thì không được gọi API tính giá (tránh 401 redirect)
    expect(calculatePrice).not.toHaveBeenCalled();
  });

  it("bấm slot khi chưa đăng nhập → nút Tiếp tục hiện và không bị disabled", async () => {
    await openCourtDetail();

    fireEvent.click(screen.getByText("slot-11"));

    const btn = await screen.findByRole("button", { name: /Tiếp tục/ });
    expect(btn).toBeTruthy();
    expect(btn.disabled).toBe(false);
  });

  it("bấm Tiếp tục khi chưa đăng nhập → redirect /login với from=/booking/confirm và payload trong fromState", async () => {
    await openCourtDetail();

    fireEvent.click(screen.getByText("slot-11"));
    fireEvent.click(await screen.findByRole("button", { name: /Tiếp tục/ }));

    expect(await screen.findByText("LOGIN:/booking/confirm:PAYLOAD")).toBeTruthy();
    expect(sessionStorage.getItem("pendingBooking")).toBeNull();
  });

  it("bấm link 'Đăng nhập' (xem tổng tiền) khi chưa đăng nhập → cũng chuyển /login kèm payload", async () => {
    await openCourtDetail();

    fireEvent.click(screen.getByText("slot-11"));
    fireEvent.click(screen.getByRole("button", { name: "Đăng nhập" }));

    expect(await screen.findByText("LOGIN:/booking/confirm:PAYLOAD")).toBeTruthy();
    expect(sessionStorage.getItem("pendingBooking")).toBeNull();
  });

  it("mở lại /courts/:id sau khi đăng nhập → không tự chuyển trang xác nhận", async () => {
    localStorage.setItem("access_token", "tok");
    getMe.mockResolvedValue({ data: { id: 1, role: "customer" } });
    renderAt("/courts/3");
    expect(await screen.findByText("Sân Test")).toBeTruthy();
    expect(screen.queryByText("STUB_BOOKING_CONFIRM")).toBeNull();
  });

  it("bấm slot khi đã đăng nhập → gọi calculatePrice và hiện tổng tiền, không hiện nhắn đăng nhập", async () => {
    localStorage.setItem("access_token", "tok");
    getMe.mockResolvedValue({ data: { id: 1, role: "customer" } });
    await openCourtDetail();

    fireEvent.click(screen.getByText("slot-11"));

    // Đợi API giá resolve và thanh tóm tắt cập nhật
    await waitFor(() => expect(calculatePrice).toHaveBeenCalled());
    expect(screen.queryByText("để xem tổng tiền")).toBeNull();
    expect(screen.queryByRole("button", { name: "Đăng nhập" })).toBeNull();
  });

  it("calculatePrice lỗi khi đã đăng nhập → hiện thông báo lỗi và khóa nút Tiếp tục", async () => {
    localStorage.setItem("access_token", "tok");
    getMe.mockResolvedValue({ data: { id: 1, role: "customer" } });
    calculatePrice.mockRejectedValue({ code: "NETWORK_ERROR", message: "Không tính được giá." });
    await openCourtDetail();

    fireEvent.click(screen.getByText("slot-11"));

    expect(await screen.findByText("Không tính được giá. Chọn lại khung giờ để thử lại.")).toBeTruthy();
    const btn = await screen.findByRole("button", { name: /Tiếp tục/ });
    expect(btn.disabled).toBe(true);
    expect(screen.queryByText(/LOGIN:/)).toBeNull();
  });

  it("bấm Tiếp tục khi đã đăng nhập → vào /booking/confirm không qua /login", async () => {
    localStorage.setItem("access_token", "tok");
    getMe.mockResolvedValue({ data: { id: 1, role: "customer" } });
    await openCourtDetail();

    fireEvent.click(screen.getByText("slot-11"));
    const btn = await screen.findByRole("button", { name: /Tiếp tục/ });
    await waitFor(() => expect(btn.disabled).toBe(false));
    fireEvent.click(btn);

    expect(await screen.findByText("STUB_BOOKING_CONFIRM")).toBeTruthy();
    expect(screen.queryByText(/LOGIN:/)).toBeNull();
  });
});
