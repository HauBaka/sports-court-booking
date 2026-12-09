import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import TeamPostsPage from "./TeamPostsPage";
import { listTeamPosts } from "../../services/teamPostService";
import { useRole } from "../../context/RoleContext";
import { useUser } from "../../context/UserContext";

vi.mock("../../services/teamPostService", () => ({ listTeamPosts: vi.fn() }));
vi.mock("../../context/RoleContext", () => ({ useRole: vi.fn() }));
vi.mock("../../context/UserContext", () => ({ useUser: vi.fn() }));

const post = (over = {}) => ({
  id: 1, user_id: 2, court_name: "Sân 1", facility_name: "CS A", play_date: "2999-01-01",
  start_at: "2999-01-01T10:00:00Z", title: "Cần 2 bạn", author_name: "An",
  players_needed: 2, accepted_count: 0, ...over,
});

const show = async (p, { token = true, user = { id: 1 }, role = "customer" } = {}) => {
  if (token) localStorage.setItem("access_token", "x");
  useRole.mockReturnValue({ role });
  useUser.mockReturnValue({ user });
  listTeamPosts.mockResolvedValue({ data: [p], meta: { total: 1, total_pages: 1 } });
  render(<MemoryRouter><TeamPostsPage /></MemoryRouter>);
  await screen.findByText("Cần 2 bạn");
};

describe("TeamPostsPage - nút trên thẻ", () => {
  beforeEach(() => localStorage.clear());
  afterEach(() => { cleanup(); vi.clearAllMocks(); });

  it("chưa đăng nhập thì Xin tham gia dẫn tới /login", async () => {
    await show(post(), { token: false });
    expect(screen.getByRole("link", { name: "Xin tham gia" }).getAttribute("href")).toBe("/login");
  });

  it("bài của mình thì hiện Bài của bạn", async () => {
    await show(post({ user_id: 1 }));
    expect(screen.getByRole("button", { name: "Bài của bạn" })).toBeTruthy();
  });

  it("bài đã tới giờ chơi thì nút khóa và ghi lý do", async () => {
    await show(post({ start_at: "2000-01-01T10:00:00Z" }));
    const btn = screen.getByRole("button", { name: "Đã tới giờ chơi" });
    expect(btn.disabled).toBe(true);
  });

  it("bài còn hạn thì nút Xin tham gia dùng được", async () => {
    await show(post());
    expect(screen.getByRole("button", { name: "Xin tham gia" }).disabled).toBe(false);
  });

  it("owner cũng thấy nút Xin tham gia", async () => {
    await show(post(), { role: "owner" });
    expect(screen.getByRole("button", { name: "Xin tham gia" })).toBeTruthy();
  });

  it("đã đăng nhập nhưng user chưa tải xong thì không hiện nút Xin tham gia", async () => {
    await show(post({ user_id: 1 }), { user: null });
    expect(screen.queryByRole("button", { name: "Xin tham gia" })).toBeNull();
    expect(screen.queryByRole("link", { name: "Xin tham gia" })).toBeNull();
  });

  it("admin không thấy nút Xin tham gia", async () => {
    await show(post(), { role: "admin" });
    expect(screen.queryByRole("button", { name: "Xin tham gia" })).toBeNull();
  });

  it("owner bấm Bài của bạn vẫn có chip để quay lại Tất cả bài", async () => {
    await show(post({ user_id: 1 }), { role: "owner" });
    fireEvent.click(screen.getByRole("button", { name: "Bài của bạn" }));
    fireEvent.click(await screen.findByRole("button", { name: "Tất cả bài" }));
    expect(screen.getByRole("button", { name: "Tất cả bài" }).className).toContain("on");
  });
});
