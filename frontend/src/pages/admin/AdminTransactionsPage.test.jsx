import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import RequireRole from "../../components/RequireRole";
import AdminTransactionsPage from "./AdminTransactionsPage";
import { getAdminTransactions, searchUsers } from "../../services/adminService";
import { getMe } from "../../services/authService";

vi.mock("../../services/adminService", () => ({ getAdminTransactions: vi.fn(), searchUsers: vi.fn() }));
vi.mock("../../services/authService", () => ({ getMe: vi.fn() }));

// Ví dụ ở mục 5.5 của docs/api-endpoints.md
const TXS = [
  { id: 702, user_id: 12, user_name: "Nguyễn Văn A", type: "DEPOSIT", amount: 39000, balance_after: 261000,
    related_booking_id: 120, created_by: null, created_at: "2026-12-08T11:00:00Z" },
  { id: 701, user_id: 12, user_name: "Nguyễn Văn A", type: "TOPUP", amount: 200000, balance_after: 300000,
    related_booking_id: null, created_by: 9, created_at: "2026-12-07T17:10:00Z" },
];
const reply = (data = TXS, meta = {}) => ({
  data,
  meta: { page: 1, limit: 10, total: data.length, total_pages: 1, ...meta },
});
// Tham số của lần gọi API gần nhất
const lastCall = () => getAdminTransactions.mock.lastCall[0];

function setup(role = "admin") {
  localStorage.setItem("access_token", "tok");
  getMe.mockResolvedValue({ data: { id: 1, role } });
  render(
    <MemoryRouter initialEntries={["/admin/transactions"]}>
      <Routes>
        <Route element={<RequireRole roles="admin" />}>
          <Route path="/admin/transactions" element={<AdminTransactionsPage />} />
        </Route>
        <Route path="/unauthorized" element={<p>KHONG_QUYEN</p>} />
      </Routes>
    </MemoryRouter>
  );
}

describe("AdminTransactionsPage", () => {
  beforeEach(() => {
    Element.prototype.scrollIntoView = vi.fn(); // jsdom không có hàm này, Select cần
    getAdminTransactions.mockResolvedValue(reply());
  });

  afterEach(() => {
    cleanup();
    localStorage.clear();
    vi.clearAllMocks();
  });

  it("admin thấy bảng, tiền đúng dấu và giờ Việt Nam", async () => {
    setup();
    const deposit = (await screen.findByText("Đơn #120")).closest("tr");
    expect(deposit).toHaveTextContent("−39.000 ₫");
    const topup = screen.getByText("Quản trị viên").closest("tr");
    expect(topup).toHaveTextContent("+200.000 ₫");
    expect(topup).toHaveTextContent("00:10"); // 17:10 UTC ngày 07 = 00:10 ngày 08 giờ VN
    expect(topup).toHaveTextContent("08/12/2026");
  });

  it.each(["customer", "owner"])("%s bị chuyển về trang không có quyền", async (role) => {
    setup(role);
    expect(await screen.findByText("KHONG_QUYEN")).toBeInTheDocument();
    expect(getAdminTransactions).not.toHaveBeenCalled();
  });

  it("lọc theo người dùng: tìm tên, chọn người, gửi user_id", async () => {
    searchUsers.mockResolvedValue({ data: [{ id: 12, name: "Nguyễn Văn A", email: "a@x.vn" }] });
    setup();
    await screen.findByText("Đơn #120");
    fireEvent.change(screen.getByLabelText("Người dùng"), { target: { value: "Nguyễn" } });
    fireEvent.click(screen.getByRole("button", { name: "Tìm người dùng" }));
    fireEvent.click(await screen.findByRole("button", { name: /a@x\.vn/ }));
    await waitFor(() => expect(lastCall()).toMatchObject({ userId: 12, page: 1 }));
  });

  it("đổi trang, rồi lọc loại thì quay về trang 1", async () => {
    getAdminTransactions.mockResolvedValue(reply(TXS, { total: 25, total_pages: 3 }));
    setup();
    await screen.findByText("Đơn #120");
    fireEvent.click(screen.getByRole("button", { name: "Trang sau" }));
    await waitFor(() => expect(lastCall()).toMatchObject({ page: 2 }));
    fireEvent.click(screen.getByRole("button", { name: "Loại giao dịch" }));
    fireEvent.mouseDown(screen.getByRole("option", { name: "Hoàn cọc" }));
    await waitFor(() => expect(lastCall()).toMatchObject({ type: "REFUND", page: 1 }));
  });

  it("từ ngày sau đến ngày thì báo lỗi, không gọi API", async () => {
    setup();
    await screen.findByText("Đơn #120");
    fireEvent.change(screen.getByLabelText("Từ ngày"), { target: { value: "2026-12-10" } });
    await waitFor(() => expect(lastCall()).toMatchObject({ fromDate: "2026-12-10" }));
    const calls = getAdminTransactions.mock.calls.length;
    fireEvent.change(screen.getByLabelText("Đến ngày"), { target: { value: "2026-12-08" } });
    expect(screen.getByRole("alert")).toHaveTextContent("Từ ngày không được sau");
    expect(getAdminTransactions).toHaveBeenCalledTimes(calls);
  });

  it("không có giao dịch khớp bộ lọc", async () => {
    getAdminTransactions.mockResolvedValue(reply([], { total_pages: 0 }));
    setup();
    expect(await screen.findByText(/Không có giao dịch nào/)).toBeInTheDocument();
  });

  it("lỗi thì thử lại được", async () => {
    getAdminTransactions.mockRejectedValueOnce({ message: "Mất kết nối." });
    setup();
    expect(await screen.findByRole("alert")).toHaveTextContent("Mất kết nối.");
    fireEvent.click(screen.getByRole("button", { name: "Thử lại" }));
    expect(await screen.findByText("Đơn #120")).toBeInTheDocument();
  });
});