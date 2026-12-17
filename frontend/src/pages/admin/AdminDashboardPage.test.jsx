import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import RequireRole from "../../components/RequireRole";
import AdminDashboardPage from "./AdminDashboardPage";
import { getAdminDashboard } from "../../services/adminService";
import { getMe } from "../../services/authService";

vi.mock("../../services/adminService", () => ({ getAdminDashboard: vi.fn() }));
vi.mock("../../services/authService", () => ({ getMe: vi.fn() }));

// Ví dụ ở mục 5.6 của docs/api-endpoints.md
const DASHBOARD = {
  as_of: "2026-12-12T10:00:00Z",
  users_by_role: { customer: 8, owner: 2, admin: 1 },
  facility_count: 2,
  bookings_by_status: { PENDING_DEPOSIT: 2, DEPOSITED: 1, COMPLETED: 0, CANCELLED: 1 },
  held_deposit_amount: 39000,
  total_topup_amount: 300000,
  daily_transactions: [
    { date: "2026-12-06", transaction_count: 1, total_amount: 100000 },
    { date: "2026-12-07", transaction_count: 0, total_amount: 0 },
    { date: "2026-12-08", transaction_count: 2, total_amount: 239000 },
    { date: "2026-12-09", transaction_count: 0, total_amount: 0 },
    { date: "2026-12-10", transaction_count: 0, total_amount: 0 },
    { date: "2026-12-11", transaction_count: 0, total_amount: 0 },
    { date: "2026-12-12", transaction_count: 0, total_amount: 0 },
  ],
};

function setup(role) {
  localStorage.setItem("access_token", "tok");
  getMe.mockResolvedValue({ data: { id: 1, role } });
  render(
    <MemoryRouter initialEntries={["/admin"]}>
      <Routes>
        <Route element={<RequireRole roles="admin" />}>
          <Route path="/admin" element={<AdminDashboardPage />} />
        </Route>
        <Route path="/unauthorized" element={<p>KHONG_QUYEN</p>} />
      </Routes>
    </MemoryRouter>
  );
}

describe("AdminDashboardPage", () => {
  beforeEach(() => { getAdminDashboard.mockResolvedValue({ data: DASHBOARD }); });
  afterEach(() => { cleanup(); localStorage.clear(); vi.clearAllMocks(); });

  it("admin thấy chỉ số và đủ 7 ngày", async () => {
    setup("admin");
    expect(await screen.findByText("39.000 ₫")).toBeInTheDocument();
    expect(screen.getByText("300.000 ₫")).toBeInTheDocument();
    expect(screen.getAllByRole("listitem")).toHaveLength(7);
    // Ngày 08/12: 2 giao dịch, cột cao nhất
    const day = screen.getByText("08/12").closest("li");
    expect(day).toHaveTextContent("239k");
    expect(day).toHaveTextContent("2 GD");
    expect(day.querySelector("i")).toHaveStyle({ height: "100%" });
    // Đơn theo trạng thái, nhãn tiếng Việt
    expect(screen.getByText("Chờ đặt cọc").closest(".bill-row")).toHaveTextContent("2");
  });

  it.each(["customer", "owner"])("%s bị chuyển về trang không có quyền", async (role) => {
    setup(role);
    expect(await screen.findByText("KHONG_QUYEN")).toBeInTheDocument();
    expect(getAdminDashboard).not.toHaveBeenCalled();
  });

  it("đang tải thì hiện trạng thái chờ", async () => {
    getAdminDashboard.mockReturnValue(new Promise(() => {}));
    setup("admin");
    expect(await screen.findByRole("status")).toBeInTheDocument();
  });

  it("lỗi thì hiện thông báo và thử lại được", async () => {
    getAdminDashboard.mockRejectedValueOnce({ message: "Mất kết nối." });
    setup("admin");
    expect(await screen.findByRole("alert")).toHaveTextContent("Mất kết nối.");
    fireEvent.click(screen.getByRole("button", { name: "Thử lại" }));
    expect(await screen.findByText("39.000 ₫")).toBeInTheDocument();
  });

  it("7 ngày không có giao dịch thì hiện trạng thái trống", async () => {
    const days = DASHBOARD.daily_transactions.map((d) => ({ ...d, transaction_count: 0, total_amount: 0 }));
    getAdminDashboard.mockResolvedValue({ data: { ...DASHBOARD, daily_transactions: days } });
    setup("admin");
    expect(await screen.findByText(/Chưa có giao dịch nào/)).toBeInTheDocument();
  });
});
