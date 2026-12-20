import { describe, expect, it } from "vitest";
import {
  MAX_PHOTO_BYTES,
  PHOTO_ACCEPT_ATTR,
  resolvePhotoMime,
  validatePhotoFile,
} from "./photoUpload";

const jpeg = (name = "a.jpg") => new File(["x"], name, { type: "image/jpeg" });

// jsdom tính size theo nội dung; ghi đè để thử sát ranh giới 5 MB như backend đọc.
const withSize = (file, size) => {
  Object.defineProperty(file, "size", { value: size });
  return file;
};

describe("validatePhotoFile", () => {
  it("chấp nhận JPEG, PNG, WebP theo MIME", () => {
    expect(validatePhotoFile(jpeg())).toBe("");
    expect(validatePhotoFile(new File(["x"], "b.png", { type: "image/png" }))).toBe("");
    expect(validatePhotoFile(new File(["x"], "c.webp", { type: "image/webp" }))).toBe("");
  });

  it("chấp nhận tệp thiếu MIME nếu đuôi tệp hợp lệ (jpg/jpeg/png/webp)", () => {
    expect(validatePhotoFile(new File(["x"], "photo.jpeg"))).toBe("");
    expect(validatePhotoFile(new File(["x"], "photo.PNG"))).toBe("");
    expect(validatePhotoFile(new File(["x"], "anh.webp"))).toBe("");
  });

  it("từ chối loại khác (GIF, PDF, đuôi lạ, không có tệp)", () => {
    const msg = "Chỉ chấp nhận ảnh JPEG, PNG hoặc WebP.";
    expect(validatePhotoFile(new File(["x"], "a.gif", { type: "image/gif" }))).toBe(msg);
    expect(validatePhotoFile(new File(["x"], "a.pdf", { type: "application/pdf" }))).toBe(msg);
    expect(validatePhotoFile(new File(["x"], "shell.php"))).toBe(msg);
    expect(validatePhotoFile(new File(["x"], "khong-duoi"))).toBe(msg);
    expect(validatePhotoFile(null)).toBe("Không đọc được tệp đã chọn.");
  });

  it("từ chối tệp vượt 5 MB nhưng chấp nhận đúng 5 MB", () => {
    expect(validatePhotoFile(withSize(jpeg(), MAX_PHOTO_BYTES + 1)))
      .toBe("Tệp ảnh vượt quá giới hạn 5 MB.");
    expect(validatePhotoFile(withSize(jpeg(), MAX_PHOTO_BYTES))).toBe("");
  });
});

describe("resolvePhotoMime / PHOTO_ACCEPT_ATTR", () => {
  it("ưu tiên MIME của tệp khi hợp lệ", () => {
    expect(resolvePhotoMime(new File(["x"], "doctored.png", { type: "image/jpeg" }))).toBe("image/jpeg");
  });

  it("thuộc tính accept chứa đủ MIME và đuôi được phép", () => {
    expect(PHOTO_ACCEPT_ATTR).toContain("image/webp");
    expect(PHOTO_ACCEPT_ATTR).toContain(".jpeg");
    expect(PHOTO_ACCEPT_ATTR).toContain(".webp");
  });
});
