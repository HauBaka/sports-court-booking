import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import MyBookingsPage from "./MyBookingsPage";
import { listBookings } from "../../services/bookingService";
import { UserProvider } from "../../context/UserContext";
import { RoleProvider } from "../../context/RoleContext";
import { getMe } from "../../services/authService";

vi.mock("../../services/bookingService", () => ({ listBookings: vi.fn() }));
vi.mock("../../services/authService",    () => ({ getMe: vi.fn() }));

// ─── Helpers ──────────────────────────────────────────────────

const page = (data, total = data.length) => ({
  data,
  meta: { page: 1, limit: 8, total, total_pages: Math.ceil(total / 8) },
});

/** Tạo booking stub. start_at mặc định là tương lai. */
const bk = (over = {}) => ({
  id: 1,
  facility_name: "Sân A",
  court_name: "Sân 1",
  play_date: "2027-01-10",
  start_at: "2027-01-10T02:00:00Z",   // 09:00 VN — tương lai
  end_at:   "2027-01-10T04:00:00Z",
  total_amount: 200000,
  deposit_amount: 60000,
  status: "DEPOSITED",
  ...over,
});

/** Mock 4 listBookings calls (thống kê) + 1 call danh sách chính */
function mockAll({ main = [], pending = [], deposited = [] } = {}) {
  getMe.mockResolvedValue({ data: { id: 1, name: "Test", role: "customer", wallet: { balance: 0 } } });
  listBookings.mockImplementation(({ status } = {}) => {
    if (status === "PENDING_DEPOSIT") return Promise.resolve(page(pending));
    if (status === "DEPOSITED")       return Promise.resolve(page(deposited));
    if (status === "COMPLETED")       return Promise.resolve(page([]));
    if (status === "CANCELLED")       return Promise.resolve(page([]));
    return Promise.resolve(page(main));  // danh sách chính (tab ALL)
  });
}

function setup() {
  return render(
    <MemoryRouter>
      <RoleProvider>
        <UserProvider>
          <MyBookingsPage />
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

describe("MyBookingsPage — UpNext", () => {
  afterEach(() => { cleanup(); vi.clearAllMocks(); });

  it("chọn buổi gần nhất trong tương lai từ PENDING+DEPOSITED", async () => {
    const soon = bk({ id: 2, facility_name: "Sân Gần", start_at: "2027-01-05T02:00:00Z", play_date: "2027-01-05", status: "DEPOSITED" });
    const later = bk({ id: 3, facility_name: "Sân Xa",  start_at: "2027-01-20T02:00:00Z", play_date: "2027-01-20", status: "DEPOSITED" });
    mockAll({ main: [later, soon], deposited: [later, soon] });

    setup();
    // UpNext phải chọn "Sân Gần" (start_at nhỏ hơn)
    const sidebar = await screen.findByLabelText("Buổi sắp tới");
    expect(sidebar.textContent).toContain("Sân Gần");
    expect(sidebar.textContent).not.toContain("Sân Xa");
  });

  it("không hiện buổi đã qua trong UpNext", async () => {
    const past = bk({ id: 4, facility_name: "Sân Cũ", start_at: "2020-01-01T02:00:00Z", play_date: "2020-01-01", status: "DEPOSITED" });
    mockAll({ main: [past], deposited: [past] });

    setup();
    expect(await screen.findByText("Chưa có buổi sắp tới")).toBeTruthy();
  });

  it("hiện đúng nhãn Cần đặt cọc khi status PENDING_DEPOSIT", async () => {
    const pending = bk({ id: 6, facility_name: "Sân Pending", status: "PENDING_DEPOSIT" });
    mockAll({ main: [pending], pending: [pending] });

    setup();
    const sidebar = await screen.findByLabelText("Buổi sắp tới");
    expect(sidebar.textContent).toContain("Sân Pending");
    expect(sidebar.textContent).toContain("Cần đặt cọc");
  });
});

// ─── Owner (SCB-334) ──────────────────────────────────────────

/** JWT giả chỉ để RoleContext đọc role, không verify. */
const fakeToken = (role) => `x.${btoa(JSON.stringify({ role }))}.y`;

describe("MyBookingsPage — owner", () => {
  afterEach(() => { cleanup(); vi.clearAllMocks(); localStorage.clear(); });

  it("chỉ liệt kê đơn owner tự đặt, bỏ đơn của khách tại cơ sở mình", async () => {
    localStorage.setItem("access_token", fakeToken("owner"));
    getMe.mockResolvedValue({ data: { id: 2, name: "Owner", role: "owner", wallet: { balance: 0 } } });
    const mine  = bk({ id: 10, user_id: 2, facility_name: "Sân Owner Khác" });
    const guest = bk({ id: 11, user_id: 5, facility_name: "Sân Của Tôi" });
    listBookings.mockResolvedValue({ data: [mine, guest], meta: { page: 1, limit: 100, total: 2, total_pages: 1 } });

    setup();
    expect((await screen.findAllByText("Sân Owner Khác")).length).toBeGreaterThan(0);
    expect(screen.queryByText("Sân Của Tôi")).toBeNull();
    // Không lọc theo facility_id và lấy limit lớn để lọc ở client
    expect(listBookings).toHaveBeenCalledWith({ page: 1, limit: 100 });
  });

  it("tải hết các trang trước khi lọc", async () => {
    localStorage.setItem("access_token", fakeToken("owner"));
    getMe.mockResolvedValue({ data: { id: 2, name: "Owner", role: "owner", wallet: { balance: 0 } } });
    listBookings.mockImplementation(({ page: p }) => Promise.resolve({
      data: [bk({ id: p, user_id: p === 2 ? 2 : 9, facility_name: `Sân trang ${p}` })],
      meta: { page: p, limit: 100, total: 2, total_pages: 2 },
    }));

    setup();
    expect((await screen.findAllByText("Sân trang 2")).length).toBeGreaterThan(0);
    expect(screen.queryByText("Sân trang 1")).toBeNull();
    expect(listBookings).toHaveBeenCalledTimes(2);
  });

  it("getMe đang chạy thì chưa báo lỗi", () => {
    localStorage.setItem("access_token", fakeToken("owner"));
    getMe.mockReturnValue(new Promise(() => {}));

    setup();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("getMe lỗi, bấm Thử lại thì tải được danh sách", async () => {
    localStorage.setItem("access_token", fakeToken("owner"));
    getMe
      .mockRejectedValueOnce({ code: "NETWORK_ERROR" })
      .mockResolvedValue({ data: { id: 2, name: "Owner", role: "owner", wallet: { balance: 0 } } });
    listBookings.mockResolvedValue(page([bk({ id: 10, user_id: 2, facility_name: "Sân Owner Khác" })]));

    setup();
    await userEvent.click(await screen.findByRole("button", { name: "Thử lại" }));
    expect((await screen.findAllByText("Sân Owner Khác")).length).toBeGreaterThan(0);
    expect(screen.queryByRole("alert")).toBeNull();
    expect(listBookings).toHaveBeenCalledTimes(1);
  });
});
