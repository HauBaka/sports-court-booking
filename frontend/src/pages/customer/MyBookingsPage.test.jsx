import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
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

  it("đơn CANCELLED không được chọn làm buổi sắp tới", async () => {
    const cancelled = bk({ id: 5, facility_name: "Sân Hủy", status: "CANCELLED" });
    // deposited rỗng nên UpNext không có
    mockAll({ main: [cancelled], deposited: [] });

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
