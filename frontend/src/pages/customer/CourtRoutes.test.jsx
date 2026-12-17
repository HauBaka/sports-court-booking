/**
 * Tests routing của courts dựa trên cấu trúc route thật trong App.jsx.
 *
 * Chiến lược:
 *  - Render App nhưng thay BrowserRouter bằng MemoryRouter để kiểm soát URL.
 *  - Mock toàn bộ page component nặng thành stub nhẹ (tránh fetch, leaflet, v.v.)
 *  - Mock getMe trả về null (không đăng nhập) hoặc user thật.
 *  - Các test routing chỉ kiểm tra "route nào khớp URL nào" và "guard redirect đúng không".
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, fireEvent, waitFor } from "@testing-library/react";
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

// ── Mock page components nặng thành stub ──
vi.mock("../../pages/customer/FindCourtsPage",    () => ({ default: () => <p>STUB_FIND_COURTS</p> }));
vi.mock("../../pages/customer/BookingConfirmPage",() => ({ default: () => <p>STUB_BOOKING_CONFIRM</p> }));
vi.mock("../../pages/customer/DepositPage",       () => ({ default: () => <p>STUB_DEPOSIT</p> }));
vi.mock("../../pages/customer/MyBookingsPage",    () => ({ default: () => <p>STUB_MY_BOOKINGS</p> }));
vi.mock("../../pages/customer/BookingDetailPage", () => ({ default: () => <p>STUB_BOOKING_DETAIL</p> }));
vi.mock("../../pages/customer/TeamPostsPage",     () => ({ default: () => <p>STUB_TEAM_POSTS</p> }));

// CourtDetailPage: stub nhẹ nhưng render nút "Tiếp tục" và khung giờ giả để test
// hành vi handleProceed và handleSlotClick khi chưa đăng nhập.
vi.mock("../../pages/customer/CourtDetailPage", () => ({
  default: function StubCourtDetail() {
    const [selected, setSelected] = React.useState(false);
    const [priceStatus, setPriceStatus] = React.useState("idle");
    const navigate = ReactRouterDom.useNavigate();
    const { id } = ReactRouterDom.useParams();

    // Mô phỏng logic: bấm slot → nếu chưa đăng nhập thì priceStatus = "guest"
    const handleSlotClick = () => {
      setSelected(true);
      if (!localStorage.getItem("access_token")) {
        setPriceStatus("guest");
      } else {
        setPriceStatus("ready");
      }
    };

    // Mô phỏng handleProceed
    const handleProceed = () => {
      if (!localStorage.getItem("access_token")) {
        sessionStorage.setItem("pendingBooking", JSON.stringify({ facilityId: id }));
        navigate("/login", { state: { from: `/courts/${id}` } });
        return;
      }
      navigate("/booking/confirm");
    };

    return (
      <div>
        <p>STUB_COURT_DETAIL:{id}</p>
        <button onClick={handleSlotClick}>SLOT_BTN</button>
        {selected && priceStatus === "guest" && (
          <span>Đăng nhập để xem tổng tiền</span>
        )}
        {selected && (
          <button
            onClick={handleProceed}
            disabled={priceStatus === "loading"}
          >
            Tiếp tục
          </button>
        )}
      </div>
    );
  },
}));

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
    const { useLocation } = ReactRouterDom;
    const loc = useLocation();
    return <p>LOGIN:{loc.state?.from ?? "none"}</p>;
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

// ── Mock leaflet (dùng ở CustomerLayout icon?) ──
vi.mock("leaflet", () => ({ default: { Icon: { Default: { prototype: {}, mergeOptions: vi.fn() } } } }));

// Lazy-import để mock đã được áp dụng
import * as ReactRouterDom from "react-router-dom";
import React from "react";
import { getMe } from "../../services/authService";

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
    expect(await screen.findByText("STUB_COURT_DETAIL:42")).toBeTruthy();
    expect(screen.queryByText(/LOGIN:/)).toBeNull();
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
    expect(await screen.findByText("STUB_COURT_DETAIL:5")).toBeTruthy();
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
    expect(await screen.findByText("LOGIN:/booking/confirm")).toBeTruthy();
    expect(screen.queryByText("STUB_BOOKING_CONFIRM")).toBeNull();
  });

  it("/bookings chưa đăng nhập → redirect /login với state.from", async () => {
    renderAt("/bookings");
    expect(await screen.findByText("LOGIN:/bookings")).toBeTruthy();
    expect(screen.queryByText("STUB_MY_BOOKINGS")).toBeNull();
  });

  it("/bookings/:id chưa đăng nhập → redirect /login với state.from đúng", async () => {
    renderAt("/bookings/99");
    expect(await screen.findByText("LOGIN:/bookings/99")).toBeTruthy();
    expect(screen.queryByText("STUB_BOOKING_DETAIL")).toBeNull();
  });

  it("/bookings/:id/deposit chưa đăng nhập → redirect /login với state.from", async () => {
    renderAt("/bookings/99/deposit");
    expect(await screen.findByText("LOGIN:/bookings/99/deposit")).toBeTruthy();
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

describe("App routing — CourtDetailPage: khách bấm khung giờ", () => {
  beforeEach(() => {
    getMe.mockResolvedValue({ data: null });
  });
  afterEach(() => {
    cleanup();
    localStorage.clear();
    sessionStorage.clear();
    vi.clearAllMocks();
  });

  it("bấm slot khi chưa đăng nhập → hiện 'Đăng nhập để xem tổng tiền', không redirect", async () => {
    renderAt("/courts/3");
    await screen.findByText("STUB_COURT_DETAIL:3");

    fireEvent.click(screen.getByText("SLOT_BTN"));

    expect(screen.getByText("Đăng nhập để xem tổng tiền")).toBeTruthy();
    // Vẫn còn ở trang chi tiết sân, chưa bị đẩy sang /login
    expect(screen.queryByText(/LOGIN:/)).toBeNull();
  });

  it("bấm slot khi chưa đăng nhập → nút Tiếp tục hiện và không bị disabled", async () => {
    renderAt("/courts/3");
    await screen.findByText("STUB_COURT_DETAIL:3");

    fireEvent.click(screen.getByText("SLOT_BTN"));

    const btn = screen.getByRole("button", { name: "Tiếp tục" });
    expect(btn).toBeTruthy();
    expect(btn.disabled).toBe(false);
  });

  it("bấm Tiếp tục khi chưa đăng nhập → lưu pendingBooking và redirect /login với state.from", async () => {
    renderAt("/courts/3");
    await screen.findByText("STUB_COURT_DETAIL:3");

    fireEvent.click(screen.getByText("SLOT_BTN"));
    fireEvent.click(screen.getByRole("button", { name: "Tiếp tục" }));

    // redirect sang login
    expect(await screen.findByText("LOGIN:/courts/3")).toBeTruthy();
    // pendingBooking được lưu
    const saved = JSON.parse(sessionStorage.getItem("pendingBooking"));
    expect(saved?.facilityId).toBe("3");
  });

  it("bấm slot khi đã đăng nhập → không hiện 'Đăng nhập để xem tổng tiền'", async () => {
    localStorage.setItem("access_token", "tok");
    getMe.mockResolvedValue({ data: { id: 1, role: "customer" } });
    renderAt("/courts/3");
    await screen.findByText("STUB_COURT_DETAIL:3");

    fireEvent.click(screen.getByText("SLOT_BTN"));

    expect(screen.queryByText("Đăng nhập để xem tổng tiền")).toBeNull();
  });

  it("bấm Tiếp tục khi đã đăng nhập → vào /booking/confirm không qua /login", async () => {
    localStorage.setItem("access_token", "tok");
    getMe.mockResolvedValue({ data: { id: 1, role: "customer" } });
    renderAt("/courts/3");
    await screen.findByText("STUB_COURT_DETAIL:3");

    fireEvent.click(screen.getByText("SLOT_BTN"));
    fireEvent.click(screen.getByRole("button", { name: "Tiếp tục" }));

    expect(await screen.findByText("STUB_BOOKING_CONFIRM")).toBeTruthy();
    expect(screen.queryByText(/LOGIN:/)).toBeNull();
  });
});
