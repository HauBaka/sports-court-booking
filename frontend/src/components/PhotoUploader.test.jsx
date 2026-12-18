import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import PhotoUploader from "./PhotoUploader";

// Thay nguyên module service bằng giả lập: component chỉ cần photoApiFor(kind).
vi.mock("../services/photoService", () => ({ photoApiFor: vi.fn() }));

import { photoApiFor } from "../services/photoService";

const addPhoto = vi.fn();
const removePhoto = vi.fn();

const PHOTOS = [
  { id: 11, url: "https://r2/f1.jpg", is_primary: true, sort_order: 0 },
  { id: 12, url: "https://r2/f2.jpg", is_primary: false, sort_order: 1 },
];

function setup(props = {}) {
  const onAdded = vi.fn();
  const onRemoved = vi.fn();
  render(
    <PhotoUploader
      kind="facility"
      id={7}
      photos={PHOTOS}
      onAdded={onAdded}
      onRemoved={onRemoved}
      {...props}
    />
  );
  return { onAdded, onRemoved };
}

const pick = (file) => fireEvent.change(screen.getByLabelText("Chọn tệp ảnh"), {
  target: { files: [file] },
});

const oversize = (file) => {
  Object.defineProperty(file, "size", { value: 5 * 1024 * 1024 + 1 });
  return file;
};

describe("PhotoUploader", () => {
  beforeEach(() => {
    photoApiFor.mockImplementation((kind) => ({
      add: addPhoto,
      remove: removePhoto,
      limit: kind === "court" ? 5 : 10,
      label: kind === "court" ? "sân con" : "cơ sở",
    }));
    URL.createObjectURL = vi.fn(() => "blob:preview");
    URL.revokeObjectURL = vi.fn();
  });

  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it("hiển thị ảnh hiện có, gắn nhãn ảnh chính và hướng dẫn giới hạn", () => {
    setup();
    expect(screen.getByAltText("Ảnh cơ sở 11")).toBeTruthy();
    expect(screen.getByAltText("Ảnh cơ sở 12")).toBeTruthy();
    expect(screen.getByText("Chính")).toBeTruthy();
    expect(screen.getByText(/không quá 10 ảnh/i)).toBeTruthy();
    expect(screen.getByText(/JPEG, PNG hoặc WebP, tối đa 5 MB/i)).toBeTruthy();
  });

  it("tệp sai loại bị chặn trước khi gửi, hiện lỗi rõ và vẫn cho chọn lại", () => {
    const { onAdded } = setup();
    pick(new File(["x"], "a.gif", { type: "image/gif" }));
    expect(screen.getByRole("alert").textContent)
      .toBe("Chỉ chấp nhận ảnh JPEG, PNG hoặc WebP.");
    expect(addPhoto).not.toHaveBeenCalled();
    expect(onAdded).not.toHaveBeenCalled();
    expect(screen.queryByAltText("Xem trước ảnh mới")).toBeNull();

    // Chọn lại chính tệp đó vẫn kích hoạt change vì input đã được reset.
    pick(new File(["x"], "b.jpg", { type: "image/jpeg" }));
    expect(screen.getByAltText("Xem trước ảnh mới")).toBeTruthy();
  });

  it("tệp vượt 5 MB bị chặn với thông điệp khớp backend", () => {
    setup();
    pick(oversize(new File(["x"], "big.jpg", { type: "image/jpeg" })));
    expect(screen.getByRole("alert").textContent).toBe("Tệp ảnh vượt quá giới hạn 5 MB.");
    expect(addPhoto).not.toHaveBeenCalled();
  });

  it("chọn tệp hợp lệ: có xem trước, tải lên rồi báo về ảnh mới", async () => {
    const { onAdded } = setup();
    const file = new File(["x"], "moi.png", { type: "image/png" });
    pick(file);

    const preview = screen.getByAltText("Xem trước ảnh mới");
    expect(preview.getAttribute("src")).toBe("blob:preview");

    addPhoto.mockResolvedValue({ data: { id: 99, url: "https://r2/moi.png" } });
    fireEvent.click(screen.getByRole("button", { name: "Tải lên" }));
    await waitFor(() => expect(onAdded).toHaveBeenCalledWith({ id: 99, url: "https://r2/moi.png" }));
    expect(addPhoto).toHaveBeenCalledWith(7, file);
    expect(screen.queryByAltText("Xem trước ảnh mới")).toBeNull();
    expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:preview");
  });

  it("hủy xem trước thì không gửi và đã thu hồi blob URL", () => {
    setup();
    pick(new File(["x"], "moi.png", { type: "image/png" }));
    fireEvent.click(screen.getByRole("button", { name: "Hủy" }));
    expect(screen.queryByAltText("Xem trước ảnh mới")).toBeNull();
    expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:preview");
    expect(addPhoto).not.toHaveBeenCalled();
  });

  it("lỗi backend hiện đúng thông điệp tiếng Việt", async () => {
    setup();
    pick(new File(["x"], "moi.jpg", { type: "image/jpeg" }));
    addPhoto.mockRejectedValue({ code: "PHOTO_LIMIT_REACHED" });
    fireEvent.click(screen.getByRole("button", { name: "Tải lên" }));
    expect(await screen.findByText("Mỗi cơ sở chỉ được tối đa 10 ảnh.")).toBeTruthy();

    addPhoto.mockRejectedValue({ code: "IMAGE_STORAGE_UNAVAILABLE" });
    fireEvent.click(screen.getByRole("button", { name: "Tải lên" }));
    expect(await screen.findByText(/không khả dụng/i)).toBeTruthy();
  });

  it("xóa ảnh gọi API đúng cặp id rồi báo về ảnh đã xóa", async () => {
    const { onRemoved } = setup();
    removePhoto.mockResolvedValue({});
    fireEvent.click(screen.getByRole("button", { name: "Xóa ảnh 11" }));
    await waitFor(() => expect(onRemoved).toHaveBeenCalledWith(11));
    expect(removePhoto).toHaveBeenCalledWith(7, 11);
  });

  it("đủ số ảnh thì ẩn nút thêm và gợi ý đã đạt giới hạn", () => {
    const photos = Array.from({ length: 10 }, (_, i) => ({ id: i + 1, url: `u${i}` }));
    setup({ photos });
    expect(screen.queryByRole("button", { name: "Thêm ảnh" })).toBeNull();
    expect(screen.getByText(/Đã đủ 10 ảnh cho cơ sở này/i)).toBeTruthy();
  });

  it("bộ ảnh sân con dùng nhãn và giới hạn 5 ảnh", () => {
    setup({ kind: "court", id: 3, photos: PHOTOS });
    expect(screen.getByText("Ảnh sân con")).toBeTruthy();
    expect(screen.getByText(/không quá 5 ảnh/i)).toBeTruthy();
    expect(photoApiFor).toHaveBeenCalledWith("court");
  });

  it("title=null ẩn tiêu đề khối ảnh", () => {
    setup({ title: null });
    expect(screen.queryByText("Ảnh cơ sở")).toBeNull();
  });

  it("deletable=false ẩn nút xóa từng ảnh", () => {
    setup({ deletable: false });
    expect(screen.queryByRole("button", { name: "Xóa ảnh 11" })).toBeNull();
  });
});

describe("PhotoUploader — chế độ avatar", () => {
  const addAvatar = vi.fn();

  const renderAvatar = (props = {}) => {
    const onAdded = vi.fn();
    render(
      <PhotoUploader
        kind="avatar"
        id={42}
        photos={[{ id: "avatar", url: "https://r2/a.jpg" }]}
        onAdded={onAdded}
        {...props}
      />
    );
    return { onAdded };
  };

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

  it("hiện ảnh hiện có, không có nút xóa và vẫn cho thay ảnh mới", () => {
    renderAvatar();
    expect(screen.getByAltText(/Ảnh đại diện/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Xóa ảnh/ })).toBeNull();
    expect(screen.getByRole("button", { name: "Thêm ảnh" })).toBeTruthy();
    // Không có giới hạn số lượng nên hint chỉ nêu loại và 5 MB.
    expect(screen.getByText(/JPEG, PNG hoặc WebP, tối đa 5 MB mỗi ảnh\./)).toBeTruthy();
    expect(screen.queryByText(/không quá \d+ ảnh/)).toBeNull();
  });

  it("tải ảnh mới: gọi API thay avatar rồi trả về avatar_url qua onAdded", async () => {
    const { onAdded } = renderAvatar();
    const file = new File(["x"], "toi.jpg", { type: "image/jpeg" });
    fireEvent.change(screen.getByLabelText("Chọn tệp ảnh"), { target: { files: [file] } });

    expect(screen.getByAltText("Xem trước ảnh mới")).toBeTruthy();
    addAvatar.mockResolvedValue({ data: { avatar_url: "https://r2/moi.jpg" } });
    fireEvent.click(screen.getByRole("button", { name: "Tải lên" }));

    await waitFor(() => expect(onAdded).toHaveBeenCalledWith({ avatar_url: "https://r2/moi.jpg" }));
    expect(addAvatar).toHaveBeenCalledWith(42, file);
    expect(screen.queryByAltText("Xem trước ảnh mới")).toBeNull();
  });

  it("tệp sai loại bị chặn trước khi gọi API thay avatar", () => {
    renderAvatar();
    fireEvent.change(screen.getByLabelText("Chọn tệp ảnh"), {
      target: { files: [new File(["x"], "a.pdf", { type: "application/pdf" })] },
    });
    expect(screen.getByRole("alert").textContent).toBe("Chỉ chấp nhận ảnh JPEG, PNG hoặc WebP.");
    expect(addAvatar).not.toHaveBeenCalled();
  });
});
