import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import ApplyModal from "./ApplyModal";
import { applyTeamPost } from "../../services/teamPostService";

vi.mock("../../services/teamPostService", () => ({ applyTeamPost: vi.fn() }));

const send = () => {
  render(<ApplyModal post={{ id: 1, title: "Cần 2 bạn" }} onClose={() => {}} />);
  fireEvent.click(screen.getByRole("button", { name: "Gửi" }));
};

describe("ApplyModal", () => {
  afterEach(() => { cleanup(); vi.clearAllMocks(); });

  it("gửi thành công thì hiện thông báo", async () => {
    applyTeamPost.mockResolvedValue({ message: "Gửi thành công." });
    send();
    expect(await screen.findByText("Gửi thành công.")).toBeTruthy();
    expect(applyTeamPost).toHaveBeenCalledWith(1, null);
  });

  it.each([
    ["CANNOT_APPLY_OWN_POST", /không thể tự gửi yêu cầu/],
    ["APPLICATION_ALREADY_EXISTS", /đã có đơn ứng tuyển/],
    ["TEAM_POST_CLOSED", /không còn nhận người/],
  ])("hiện đúng lỗi %s", async (code, text) => {
    applyTeamPost.mockRejectedValue({ code });
    send();
    expect(await screen.findByText(text)).toBeTruthy();
  });
});
