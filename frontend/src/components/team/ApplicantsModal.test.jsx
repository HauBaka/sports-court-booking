import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import ApplicantsModal from "./ApplicantsModal";
import { listApplications, reviewApplication } from "../../services/teamPostService";

vi.mock("../../services/teamPostService", () => ({
  listApplications: vi.fn(),
  reviewApplication: vi.fn(),
}));

const setup = async (accepted_count, players_needed = 1, status = "OPEN") => {
  listApplications.mockResolvedValue({
    data: [{ id: 5, name: "Khách B", message: null, status: "PENDING" }],
    meta: { total: 1, total_pages: 1 },
  });
  const post = { id: 1, status, players_needed, accepted_count, start_at: "2999-01-01T00:00:00Z" };
  render(<ApplicantsModal post={post} onClose={() => {}} onChanged={() => {}} />);
  await screen.findByText("Khách B");
};

describe("ApplicantsModal", () => {
  afterEach(() => { cleanup(); vi.clearAllMocks(); vi.restoreAllMocks(); });

  it("nhận người cuối thì hỏi xác nhận, bấm Hủy thì không gửi", async () => {
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    await setup(0, 1);
    fireEvent.click(screen.getByRole("button", { name: "Nhận" }));
    expect(confirm).toHaveBeenCalledWith(expect.stringMatching(/đóng bài và từ chối các đơn còn lại/));
    expect(reviewApplication).not.toHaveBeenCalled();
  });

  it("còn nhiều chỗ thì nhận luôn, không hỏi xác nhận", async () => {
    const confirm = vi.spyOn(window, "confirm");
    reviewApplication.mockResolvedValue({});
    await setup(0, 3);
    fireEvent.click(screen.getByRole("button", { name: "Nhận" }));
    await waitFor(() => expect(reviewApplication).toHaveBeenCalledWith(1, 5, "ACCEPTED"));
    expect(confirm).not.toHaveBeenCalled();
    expect(screen.queryByText(/Bài đã đủ người/)).toBeNull();
  });

  it("từ chối thì không hỏi xác nhận", async () => {
    const confirm = vi.spyOn(window, "confirm");
    reviewApplication.mockResolvedValue({});
    await setup(0, 1);
    fireEvent.click(screen.getByRole("button", { name: "Từ chối" }));
    await waitFor(() => expect(reviewApplication).toHaveBeenCalledWith(1, 5, "REJECTED"));
    expect(confirm).not.toHaveBeenCalled();
  });

  it("bài đóng vì đủ người thì báo đã đủ người", async () => {
    await setup(1, 1, "CLOSED");
    expect(screen.getByRole("status").textContent).toMatch(/Bài đã đủ người và tự đóng/);
  });

  it("bài đóng khi chưa đủ người thì báo đã tới giờ chơi", async () => {
    await setup(1, 3, "CLOSED");
    expect(screen.getByText("1/3 người đã nhận")).toBeTruthy();
    expect(screen.getByRole("status").textContent).toMatch(/Đã tới giờ chơi nên bài đã đóng/);
    expect(screen.queryByText(/Bài đã đủ người/)).toBeNull();
  });

  it("còn chỗ thì hiện nút duyệt", async () => {
    await setup(0);
    expect(screen.getByRole("button", { name: "Nhận" })).toBeTruthy();
  });

  it("đủ người thì ẩn nút duyệt", async () => {
    await setup(1);
    expect(screen.queryByRole("button", { name: "Nhận" })).toBeNull();
  });

  it("bấm Nhận thì tăng số người nhận, tải lại danh sách và ẩn nút khi đủ người", async () => {
    const onChanged = vi.fn();
    vi.spyOn(window, "confirm").mockReturnValue(true);
    listApplications.mockResolvedValueOnce({
      data: [{ id: 5, name: "Khách B", message: null, status: "PENDING" }],
      meta: { total: 1, total_pages: 1 },
    });
    listApplications.mockResolvedValue({
      data: [{ id: 5, name: "Khách B", message: null, status: "ACCEPTED" }],
      meta: { total: 1, total_pages: 1 },
    });
    reviewApplication.mockResolvedValue({});
    const post = { id: 1, status: "OPEN", players_needed: 1, accepted_count: 0, start_at: "2999-01-01T00:00:00Z" };
    render(<ApplicantsModal post={post} onClose={() => {}} onChanged={onChanged} />);
    fireEvent.click(await screen.findByRole("button", { name: "Nhận" }));
    await waitFor(() => expect(screen.getByText("1/1 người đã nhận")).toBeTruthy());
    expect(reviewApplication).toHaveBeenCalledWith(1, 5, "ACCEPTED");
    expect(onChanged).toHaveBeenCalled();
    expect(listApplications).toHaveBeenCalledTimes(2);
    expect(screen.queryByRole("button", { name: "Nhận" })).toBeNull();
    expect(screen.getByText(/Bài đã đủ người và tự đóng/)).toBeTruthy();
  });
});
