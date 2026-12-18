import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import ProfilePage from "./ProfilePage";
import { useUser } from "../context/UserContext";
import { useRole } from "../context/RoleContext";
import { photoApiFor } from "../services/photoService";

// Thay dependencies của trang bằng giả lập: context, ví, đơn đặt và API ảnh.
vi.mock("../context/UserContext", () => ({ useUser: vi.fn() }));
vi.mock("../context/RoleContext", () => ({ useRole: vi.fn() }));
// Các promise ví/đơn để treo (không resolve) để trang không phát sinh cập nhật state
// ngoài act() trong bài test chỉ chăm vào khối avatar.
vi.mock("../services/walletService", () => ({
  getMyWallet: vi.fn(() => new Promise(() => {})),
  getMyTransactions: vi.fn(() => new Promise(() => {})),
}));
vi.mock("../services/bookingService", () => ({
  listBookings: vi.fn(() => new Promise(() => {})),
}));
vi.mock("../services/photoService", () => ({ photoApiFor: vi.fn() }));

const addAvatar = vi.fn();
const patchUser = vi.fn();
const BASE_USER = { id: 42, name: "Nguyễn Minh", email: "nm@example.com", phone: null, role: "customer", created_at: null };

function renderPage(user = BASE_USER) {
  useUser.mockReturnValue({ user, loading: false, patchUser });
  useRole.mockReturnValue({ role: user.role });
  render(
    <MemoryRouter>
      <ProfilePage />
    </MemoryRouter>
  );
}

const pick = (file) =>
  fireEvent.change(screen.getByLabelText("Chọn tệp ảnh"), { target: { files: [file] } });

describe("ProfilePage — ảnh đại diện", () => {
  beforeEach(() => {
    photoApiFor.mockImplementation((kind) =>
      kind === "avatar"
        ? { add: addAvatar, remove: null, limit: null, label: "đại diện" }
        : { add: vi.fn(), remove: vi.fn(), limit: 10, label: "cơ sở" }
    );
    URL.createObjectURL = vi.fn(() => "blob:avatar");
    URL.revokeObjectURL = vi.fn();
  });

  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it("chưa có avatar thì fallback chữ viết tắt từ tên", () => {
    renderPage();
    expect(document.querySelector("span.avatar--lg").textContent).toBe("NM");
    expect(document.querySelector("img.avatar--lg")).toBeNull();
  });

  it("đã có avatar thì hiển thị ảnh đại diện", () => {
    renderPage({ ...BASE_USER, avatar_url: "https://r2/a.jpg" });
    const img = document.querySelector("img.avatar--lg");
    expect(img).toBeTruthy();
    expect(img.getAttribute("src")).toBe("https://r2/a.jpg");
    expect(document.querySelector("span.avatar--lg")).toBeNull();
  });

  it("có nút avatar mở/đóng khối uploader khi nhấn", () => {
    renderPage({ ...BASE_USER, avatar_url: "https://r2/a.jpg" });
    const btn = screen.getByRole("button", { name: "Đổi ảnh đại diện" });

    // Mặc định: uploader ẩn
    expect(screen.queryByText("Ảnh đại diện")).toBeNull();

    // Nhấn lần 1: mở
    fireEvent.click(btn);
    expect(screen.getByText("Ảnh đại diện")).toBeTruthy();

    // Nhấn lần 2: đóng lại
    fireEvent.click(btn);
    expect(screen.queryByText("Ảnh đại diện")).toBeNull();
  });

  it("có khối PhotoUploader chế độ avatar gắn vào trang", () => {
    renderPage({ ...BASE_USER, avatar_url: "https://r2/a.jpg" });
    fireEvent.click(screen.getByRole("button", { name: "Đổi ảnh đại diện" }));
    expect(screen.getByText("Ảnh đại diện")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Thêm ảnh" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Xóa ảnh/ })).toBeNull();
  });

  it("tải ảnh hợp lệ thì gọi API avatar, cập nhật user và tự đóng uploader", async () => {
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Đổi ảnh đại diện" }));
    pick(new File(["x"], "moi.jpg", { type: "image/jpeg" }));

    addAvatar.mockResolvedValue({ data: { avatar_url: "https://r2/moi.jpg" } });
    fireEvent.click(screen.getByRole("button", { name: "Tải lên" }));

    // onChange trả [{ id: "avatar", url: "https://r2/moi.jpg" }]
    // ProfilePage đọc next[0].url và gọi patchUser
    await waitFor(() => expect(patchUser).toHaveBeenCalledWith({ avatar_url: "https://r2/moi.jpg" }));
    expect(addAvatar).toHaveBeenCalledWith(42, expect.any(File));
    expect(screen.queryByText("Ảnh đại diện")).toBeNull();
  });

  it("tệp sai loại bị chặn và không gọi API avatar", () => {
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Đổi ảnh đại diện" }));
    pick(new File(["x"], "a.gif", { type: "image/gif" }));
    expect(screen.getByRole("alert").textContent).toBe("Chỉ chấp nhận ảnh JPEG, PNG hoặc WebP.");
    expect(addAvatar).not.toHaveBeenCalled();
    expect(patchUser).not.toHaveBeenCalled();
  });
});
