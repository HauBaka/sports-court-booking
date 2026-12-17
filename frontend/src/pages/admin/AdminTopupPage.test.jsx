import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import AdminTopupPage from "./AdminTopupPage";
import { searchUsers, topupWallet } from "../../services/adminService";

// Thay API thật bằng hàm giả
vi.mock("../../services/adminService", () => ({
  searchUsers: vi.fn(),
  topupWallet: vi.fn(),
}));

const USERS = [
  { id: 12, name: "Nguyễn Văn A", email: "a@x.vn", roles: ["customer"], balance: 100000 },
  { id: 3, name: "Trần Văn Sân", email: "san@x.vn", roles: ["owner"], balance: 0 },
  { id: 9, name: "Quản Trị", email: "admin@x.vn", roles: ["admin"], balance: 0 },
];

// Mở trang, chọn khách A, nhập số tiền và nội dung
async function fillForm(amount) {
  render(<AdminTopupPage />);
  fireEvent.click(await screen.findByText("Nguyễn Văn A"));
  fireEvent.change(screen.getByLabelText("Số tiền cấp (đ)"), { target: { value: amount } });
  fireEvent.change(screen.getByLabelText("Nội dung (bắt buộc)"), { target: { value: "Cấp thử" } });
}

const submitBtn = () => screen.getByRole("button", { name: /^Cấp .* cho A$/ });

describe("AdminTopupPage", () => {
  beforeEach(() => {
    searchUsers.mockResolvedValue({
      data: USERS,
      meta: { page: 1, limit: 5, total: 3, total_pages: 1 },
    });
  });

  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it("không hiện admin trong danh sách người nhận", async () => {
    render(<AdminTopupPage />);
    expect(await screen.findByText("Nguyễn Văn A")).toBeInTheDocument();
    expect(screen.getByText("Trần Văn Sân")).toBeInTheDocument();
    expect(screen.queryByText("Quản Trị")).toBeNull();
  });

  it("đúng 50.000.000 thì cấp được", async () => {
    topupWallet.mockResolvedValue({ data: { granted_amount: 50000000, new_balance: 50100000 } });
    await fillForm("50000000");
    fireEvent.click(submitBtn());
    fireEvent.click(screen.getByRole("button", { name: "Xác nhận cấp" }));
    expect(await screen.findByText(/Đã cấp/)).toBeInTheDocument();
    expect(topupWallet).toHaveBeenCalledWith({ user_id: 12, amount: 50000000, reason: "Cấp thử" });
  });

  it("50.000.001 thì báo lỗi và khóa nút", async () => {
    await fillForm("50000001");
    expect(screen.getByRole("alert")).toHaveTextContent("tối đa 50.000.000");
    expect(submitBtn()).toBeDisabled();
  });

  it.each([
    ["TOPUP_TARGET_INVALID", /khách hàng và chủ sân/],
    ["TOPUP_AMOUNT_TOO_LARGE", /tối đa 50\.000\.000/],
  ])("BE trả %s thì hiện thông báo", async (code, text) => {
    topupWallet.mockRejectedValue({ code, message: "x" });
    await fillForm("200000");
    fireEvent.click(submitBtn());
    fireEvent.click(screen.getByRole("button", { name: "Xác nhận cấp" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(text);
  });
});