import { afterEach, describe, it, expect, vi } from "vitest";
import { act, render, screen, waitFor } from "@testing-library/react";
import CourtPhotos from "./CourtPhotos";
import { getCourt } from "../services/courtService";

vi.mock("../services/courtService", () => ({ getCourt: vi.fn() }));

const FACILITY_PHOTOS = [{ id: 9, url: "co-so", is_primary: true, sort_order: 0 }];
const response = (url) => ({ data: { photos: [{ id: 1, url, is_primary: true, sort_order: 0 }] } });

// key={id} giống cách CourtDetailPage dùng
const view = (id, facilityPhotos = FACILITY_PHOTOS) => (
  <CourtPhotos key={id} courtId={id} courtName={`Sân ${id}`}
    facilityPhotos={facilityPhotos} facilityName="Cơ sở A" />
);

describe("CourtPhotos", () => {
  afterEach(() => vi.resetAllMocks());

  it("đổi sân: bỏ ngay ảnh sân trước, phản hồi cũ về muộn không ghi đè", async () => {
    const resolve = {};
    getCourt.mockImplementation((id) => new Promise((ok) => { resolve[id] = ok; }));

    const { rerender } = render(view(1));
    expect(screen.getByLabelText("Đang tải ảnh sân")).toBeInTheDocument();
    await act(async () => resolve[1](response("san-1")));
    expect(screen.getByRole("img")).toHaveAttribute("src", "san-1");

    rerender(view(2));
    expect(screen.queryByRole("img")).toBeNull();
    rerender(view(3));
    await act(async () => resolve[3](response("san-3")));
    await act(async () => resolve[2](response("san-2")));
    expect(screen.getByRole("img")).toHaveAttribute("src", "san-3");
  });

  it("sân không có ảnh: dùng ảnh cơ sở kèm chú thích", async () => {
    getCourt.mockResolvedValue({ data: { photos: [] } });
    render(view(1));
    expect(await screen.findByRole("img")).toHaveAttribute("src", "co-so");
    expect(screen.getByText(/chưa có ảnh riêng/)).toBeInTheDocument();
  });

  it("sân và cơ sở đều không có ảnh: ẩn khối ảnh", async () => {
    getCourt.mockResolvedValue({ data: { photos: [] } });
    const { container } = render(view(1, []));
    await waitFor(() => expect(container).toBeEmptyDOMElement());
  });

  it("lỗi API: dùng ảnh cơ sở", async () => {
    getCourt.mockRejectedValue(new Error("500"));
    render(view(1));
    expect(await screen.findByRole("img")).toHaveAttribute("src", "co-so");
  });
});
