import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import CreatePostForm from "./CreatePostForm";
import { listBookings } from "../../services/bookingService";

vi.mock("../../services/bookingService", () => ({ listBookings: vi.fn() }));
vi.mock("../../services/teamPostService", () => ({ createTeamPost: vi.fn() }));

describe("CreatePostForm", () => {
  afterEach(() => { cleanup(); vi.clearAllMocks(); });

  it("không có đơn đã cọc thì dẫn sang trang tìm sân", async () => {
    listBookings.mockResolvedValue({ data: [] });
    render(<MemoryRouter><CreatePostForm onCreated={() => {}} /></MemoryRouter>);
    const link = await screen.findByRole("link", { name: "Tìm sân để đặt" });
    expect(link.getAttribute("href")).toBe("/courts");
    expect(listBookings).toHaveBeenCalledWith({ status: "DEPOSITED", limit: 100 });
  });
});
