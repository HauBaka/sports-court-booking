import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import ApplicantsModal from "./ApplicantsModal";
import { listApplications } from "../../services/teamPostService";

vi.mock("../../services/teamPostService", () => ({
  listApplications: vi.fn(),
  reviewApplication: vi.fn(),
}));

const setup = async (accepted_count) => {
  listApplications.mockResolvedValue({
    data: [{ id: 5, name: "Khách B", message: null, status: "PENDING" }],
    meta: { total: 1, total_pages: 1 },
  });
  const post = { id: 1, status: "OPEN", players_needed: 1, accepted_count, start_at: "2999-01-01T00:00:00Z" };
  render(<ApplicantsModal post={post} onClose={() => {}} onChanged={() => {}} />);
  await screen.findByText("Khách B");
};

describe("ApplicantsModal", () => {
  afterEach(() => { cleanup(); vi.clearAllMocks(); });

  it("còn chỗ thì hiện nút duyệt", async () => {
    await setup(0);
    expect(screen.getByRole("button", { name: "Nhận" })).toBeTruthy();
  });

  it("đủ người thì ẩn nút duyệt", async () => {
    await setup(1);
    expect(screen.queryByRole("button", { name: "Nhận" })).toBeNull();
  });
});
