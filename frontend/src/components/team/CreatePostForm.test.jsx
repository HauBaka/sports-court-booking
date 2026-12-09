import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import CreatePostForm from "./CreatePostForm";
import { listBookings } from "../../services/bookingService";
import { createTeamPost } from "../../services/teamPostService";
import { useUser } from "../../context/UserContext";

vi.mock("../../services/bookingService", () => ({ listBookings: vi.fn() }));
vi.mock("../../context/UserContext", () => ({ useUser: vi.fn() }));
vi.mock("../../services/teamPostService", () => ({ createTeamPost: vi.fn() }));

describe("CreatePostForm", () => {
  beforeEach(() => useUser.mockReturnValue({ user: { id: 1 } }));
  afterEach(() => { cleanup(); vi.clearAllMocks(); });

  it("không có đơn đã cọc thì dẫn sang trang tìm sân", async () => {
    listBookings.mockResolvedValue({ data: [] });
    render(<MemoryRouter><CreatePostForm onCreated={() => {}} /></MemoryRouter>);
    const link = await screen.findByRole("link", { name: "Tìm sân để đặt" });
    expect(link.getAttribute("href")).toBe("/courts");
    expect(listBookings).toHaveBeenCalledWith({ status: "DEPOSITED", limit: 100 });
  });

  it("chỉ liệt kê đơn của chính người dùng, bỏ đơn của khách khác", async () => {
    const b = (id, user_id, name) => ({ id, user_id, court_name: name, facility_name: "CS A", play_date: "2999-01-01", start_at: "2999-01-01T10:00:00Z", end_at: "2999-01-01T11:00:00Z" });
    listBookings.mockResolvedValue({ data: [b(10, 5, "Sân của khách"), b(11, 1, "Sân của tôi")] });
    render(<MemoryRouter><CreatePostForm onCreated={() => {}} /></MemoryRouter>);
    await screen.findByRole("button", { name: /Đăng bài/ });
    expect(document.body.textContent).toContain("Sân của tôi");
    expect(document.body.textContent).not.toContain("Sân của khách");
  });

  it("gửi form thì gọi createTeamPost đúng dữ liệu và gọi onCreated", async () => {
    const onCreated = vi.fn();
    listBookings.mockResolvedValue({ data: [{ id: 11, user_id: 1, court_name: "Sân 1", facility_name: "CS A", play_date: "2999-01-01", start_at: "2999-01-01T10:00:00Z" }] });
    createTeamPost.mockResolvedValue({});
    render(<MemoryRouter><CreatePostForm onCreated={onCreated} /></MemoryRouter>);
    fireEvent.change(await screen.findByLabelText("Tiêu đề"), { target: { value: "  Cần 2 bạn  " } });
    fireEvent.change(screen.getByLabelText("Số người cần"), { target: { value: "2" } });
    fireEvent.click(screen.getByRole("button", { name: "Đăng bài" }));
    await waitFor(() => expect(onCreated).toHaveBeenCalled());
    expect(createTeamPost).toHaveBeenCalledWith({ booking_id: 11, title: "Cần 2 bạn", players_needed: 2 });
  });

  it("bỏ trống tiêu đề thì báo lỗi và không gọi API", async () => {
    listBookings.mockResolvedValue({ data: [{ id: 11, user_id: 1, court_name: "Sân 1", facility_name: "CS A", play_date: "2999-01-01", start_at: "2999-01-01T10:00:00Z" }] });
    render(<MemoryRouter><CreatePostForm onCreated={() => {}} /></MemoryRouter>);
    fireEvent.click(await screen.findByRole("button", { name: "Đăng bài" }));
    expect(screen.getByRole("alert").textContent).toContain("Vui lòng nhập tiêu đề.");
    expect(createTeamPost).not.toHaveBeenCalled();
  });

  it("API báo lỗi thì hiện lỗi và không gọi onCreated", async () => {
    const onCreated = vi.fn();
    listBookings.mockResolvedValue({ data: [{ id: 11, user_id: 1, court_name: "Sân 1", facility_name: "CS A", play_date: "2999-01-01", start_at: "2999-01-01T10:00:00Z" }] });
    createTeamPost.mockRejectedValue({ message: "Đơn này đã có bài ghép đội." });
    render(<MemoryRouter><CreatePostForm onCreated={onCreated} /></MemoryRouter>);
    fireEvent.change(await screen.findByLabelText("Tiêu đề"), { target: { value: "Cần 2 bạn" } });
    fireEvent.click(screen.getByRole("button", { name: "Đăng bài" }));
    expect(await screen.findByText("Đơn này đã có bài ghép đội.")).toBeTruthy();
    expect(onCreated).not.toHaveBeenCalled();
  });
});
