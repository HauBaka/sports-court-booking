import { afterEach, describe, it, expect, vi } from "vitest";
import { act, render, screen, waitFor } from "@testing-library/react";
import CourtPhotos from "./CourtPhotos";
import { getCourt } from "../services/courtService";

vi.mock("../services/courtService", () => ({ getCourt: vi.fn() }));

const FACILITY_PHOTOS = [{ id: 9, url: "co-so", is_primary: true, sort_order: 0 }];
const response = (...urls) => ({
  data: { photos: urls.map((url, i) => ({ id: i + 1, url, is_primary: i === 0, sort_order: i })) },
});
const mainImg = () => screen.getByRole("button", { name: /Xem lớn/ }).querySelector("img");
const reservedThumbRow = (container) => container.querySelector(".gallery__thumbs");

// Không truyền key, giống cách CourtDetailPage dùng
const view = (id, facilityPhotos = FACILITY_PHOTOS) => (
  <CourtPhotos courtId={id} courtName={`Sân ${id}`}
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
    expect(mainImg()).toHaveAttribute("src", "san-1");

    rerender(view(2));
    expect(screen.queryByRole("img")).toBeNull();
    rerender(view(3));
    await act(async () => resolve[3](response("san-3")));
    await act(async () => resolve[2](response("san-2")));
    expect(mainImg()).toHaveAttribute("src", "san-3");
  });

  it("mọi trạng thái đều giữ chỗ một hàng thumbnail để khối ảnh cao bằng nhau", async () => {
    let resolve;
    getCourt.mockImplementation(() => new Promise((ok) => { resolve = ok; }));
    const { container } = render(view(1));
    expect(reservedThumbRow(container)).toBeInTheDocument(); // đang tải
    await act(async () => resolve(response("chi-mot-anh")));
    expect(reservedThumbRow(container)).toBeInTheDocument(); // 1 ảnh: không có thumbnail nhưng vẫn giữ chỗ
    expect(screen.queryAllByRole("button", { name: /^Ảnh \d/ })).toHaveLength(0);
  });

  it("sân không có ảnh: dùng ảnh cơ sở kèm nhãn sân chưa có ảnh riêng", async () => {
    getCourt.mockResolvedValue({ data: { photos: [] } });
    render(view(1));
    await waitFor(() => expect(mainImg()).toHaveAttribute("src", "co-so"));
    expect(screen.getByText("Ảnh cơ sở · sân chưa có ảnh riêng")).toBeInTheDocument();
  });

  it("lỗi API: dùng ảnh cơ sở, không nói sân chưa có ảnh", async () => {
    getCourt.mockRejectedValue(new Error("500"));
    render(view(1));
    await waitFor(() => expect(mainImg()).toHaveAttribute("src", "co-so"));
    expect(screen.getByText("Ảnh cơ sở")).toBeInTheDocument();
    expect(screen.queryByText(/chưa có ảnh riêng/)).toBeNull();
  });

  it("cơ sở không có ảnh: không hiện skeleton lúc tải, sân cũng không có thì ẩn hẳn", async () => {
    let resolve;
    getCourt.mockImplementation(() => new Promise((ok) => { resolve = ok; }));
    const { container } = render(view(1, []));
    expect(container).toBeEmptyDOMElement();
    await act(async () => resolve({ data: { photos: [] } }));
    expect(container).toBeEmptyDOMElement();
  });

  it("cơ sở không có ảnh, sân trước có ảnh: đổi sân vẫn giữ chỗ bằng skeleton", async () => {
    const resolve = {};
    getCourt.mockImplementation((id) => new Promise((ok) => { resolve[id] = ok; }));
    const { container, rerender } = render(view(1, []));
    await act(async () => resolve[1](response("san-1")));
    expect(mainImg()).toHaveAttribute("src", "san-1");

    rerender(view(2, []));
    expect(screen.getByLabelText("Đang tải ảnh sân")).toBeInTheDocument();
    expect(screen.queryByRole("img")).toBeNull();
    await act(async () => resolve[2]({ data: { photos: [] } }));
    expect(container).toBeEmptyDOMElement();
  });

  it("cơ sở không có ảnh nhưng sân có ảnh: vẫn hiện ảnh sân", async () => {
    getCourt.mockResolvedValue(response("san-1"));
    render(view(1, []));
    await waitFor(() => expect(mainImg()).toHaveAttribute("src", "san-1"));
  });
});
