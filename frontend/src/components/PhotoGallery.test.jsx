import { describe, it, expect } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import PhotoGallery from "./PhotoGallery";

const PHOTOS = [
  { id: 1, url: "u1", is_primary: false, sort_order: 0 },
  { id: 3, url: "u3", is_primary: false, sort_order: 2 },
  { id: 2, url: "u2", is_primary: true, sort_order: 1 },
];

const mainBtn = () => screen.getByRole("button", { name: /Xem lớn/ });
const srcIn = (el) => el.querySelector("img").getAttribute("src");

async function openLightbox(photos = PHOTOS) {
  const user = userEvent.setup();
  render(<PhotoGallery photos={photos} name="Sân A" />);
  await user.click(mainBtn());
  return { user, dialog: screen.getByRole("dialog") };
}

describe("PhotoGallery", () => {
  it("nhiều ảnh: ảnh chính trước rồi theo sort_order, bấm thumbnail đổi ảnh lớn", async () => {
    render(<PhotoGallery photos={PHOTOS} name="Sân A" />);
    const thumbs = screen.getAllByRole("button", { name: /^Ảnh \d/ });
    expect(thumbs.map(srcIn)).toEqual(["u2", "u1", "u3"]);
    expect(srcIn(mainBtn())).toBe("u2");

    await userEvent.click(thumbs[2]);
    expect(srcIn(mainBtn())).toBe("u3");
    expect(thumbs[2]).toHaveAttribute("aria-pressed", "true");
  });

  it("1 ảnh: ẩn dải thumbnail, xem lớn không có mũi tên", async () => {
    await openLightbox([PHOTOS[0]]);
    expect(screen.queryByRole("group")).toBeNull();
    expect(screen.queryByRole("button", { name: "Ảnh sau" })).toBeNull();
  });

  it("không có ảnh: hiện placeholder, không có nút nào", () => {
    render(<PhotoGallery photos={[]} name="Sân A" />);
    expect(screen.getByRole("img", { name: "Sân A chưa có ảnh" })).toBeInTheDocument();
    expect(screen.queryByRole("button")).toBeNull();
  });
});

describe("PhotoLightbox", () => {
  it("chuyển ảnh vòng tròn bằng phím và nút", async () => {
    const { user, dialog } = await openLightbox();
    await user.keyboard("{ArrowRight}");
    expect(srcIn(dialog)).toBe("u1");
    await user.keyboard("{ArrowLeft}{ArrowLeft}");
    expect(srcIn(dialog)).toBe("u3");
    await user.click(screen.getByRole("button", { name: "Ảnh sau" }));
    expect(srcIn(dialog)).toBe("u2");
    await user.click(screen.getByRole("button", { name: "Ảnh trước" }));
    expect(srcIn(dialog)).toBe("u3");
  });

  it("vuốt ngang chuyển ảnh, vuốt dọc thì không", async () => {
    const { dialog } = await openLightbox();
    const swipe = (dx, dy) => {
      fireEvent.touchStart(dialog, { touches: [{ clientX: 200, clientY: 200 }] });
      fireEvent.touchEnd(dialog, { changedTouches: [{ clientX: 200 + dx, clientY: 200 + dy }] });
    };
    swipe(-100, 5);
    expect(srcIn(dialog)).toBe("u1");
    swipe(-60, 150);
    expect(srcIn(dialog)).toBe("u1");
  });

  it("đang phóng to thì kéo ngang không đổi ảnh", async () => {
    const original = window.visualViewport;
    Object.defineProperty(window, "visualViewport", { value: { scale: 2.41 }, configurable: true });
    try {
      const { dialog } = await openLightbox();
      fireEvent.touchStart(dialog, { touches: [{ clientX: 200, clientY: 200 }] });
      fireEvent.touchEnd(dialog, { changedTouches: [{ clientX: 300, clientY: 200 }] });
      expect(srcIn(dialog)).toBe("u2");
    } finally {
      Object.defineProperty(window, "visualViewport", { value: original, configurable: true });
    }
  });

  it("bấm vào bộ đếm thì không đóng", async () => {
    const { user } = await openLightbox();
    await user.click(screen.getByText("1/3"));
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });

  it("Tab chỉ chạy trong hộp, Esc đóng và trả focus về ảnh chính", async () => {
    const { user } = await openLightbox();
    await user.tab();
    expect(screen.getByRole("button", { name: "Đóng" })).toHaveFocus();
    await user.tab({ shift: true });
    expect(screen.getByRole("button", { name: "Ảnh sau" })).toHaveFocus();

    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(mainBtn()).toHaveFocus();
  });

  it("đóng bằng nút X", async () => {
    const { user } = await openLightbox();
    await user.click(screen.getByRole("button", { name: "Đóng" }));
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("mở đúng ảnh đang chọn ở dải thumbnail", async () => {
    const user = userEvent.setup();
    render(<PhotoGallery photos={PHOTOS} name="Sân A" />);
    await user.click(screen.getByRole("button", { name: "Ảnh 3" }));
    await user.click(mainBtn());
    expect(srcIn(screen.getByRole("dialog"))).toBe("u3");
    expect(screen.getByText("3/3")).toBeInTheDocument();
  });

  it("khóa cuộn trang khi mở, trả lại khi đóng", async () => {
    document.body.style.overflow = "auto";
    const { user } = await openLightbox();
    expect(document.body.style.overflow).toBe("hidden");
    await user.keyboard("{Escape}");
    expect(document.body.style.overflow).toBe("auto");
    document.body.style.overflow = "";
  });

  it("bấm nền tối thì đóng", async () => {
    const { user, dialog } = await openLightbox();
    await user.click(dialog);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("bấm vào ảnh thì không đóng, bấm dải trống quanh ảnh thì đóng", async () => {
    const { dialog } = await openLightbox();
    const img = dialog.querySelector("img");
    // Khung 1000x600 chứa ảnh 800x600: ảnh hiện ở x 100–900, hai bên là dải trống
    Object.defineProperty(img, "naturalWidth", { value: 800 });
    Object.defineProperty(img, "naturalHeight", { value: 600 });
    img.getBoundingClientRect = () => ({ left: 0, top: 0, width: 1000, height: 600 });

    fireEvent.click(img, { clientX: 500, clientY: 300 });
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    fireEvent.click(img, { clientX: 50, clientY: 300 });
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});

describe("PhotoGallery bản gọn", () => {
  it("nhãn note đè lên ảnh và có trong tên nút", () => {
    render(<PhotoGallery compact photos={[PHOTOS[0]]} name="Cơ sở A" note="Ảnh cơ sở" />);
    expect(screen.getByRole("button", { name: "Xem lớn ảnh Cơ sở A (Ảnh cơ sở)" })).toBeInTheDocument();
    expect(screen.getByText("Ảnh cơ sở")).toBeInTheDocument();
  });
});
