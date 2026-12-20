import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("./api", () => ({ default: { post: vi.fn(), put: vi.fn(), delete: vi.fn() } }));

import api from "./api";
import {
  COURT_PHOTO_LIMIT,
  FACILITY_PHOTO_LIMIT,
  addCourtPhoto,
  addFacilityPhoto,
  deleteCourtPhoto,
  deleteFacilityPhoto,
  photoApiFor,
  uploadMyAvatar,
} from "./photoService";

const file = () => new File(["bytes"], "san-1.jpg", { type: "image/jpeg" });

afterEach(() => vi.clearAllMocks());

describe("photoService", () => {
  it("thêm ảnh cơ sở: POST đúng endpoint, FormData một phần `file`, header multipart", async () => {
    api.post.mockResolvedValue({ data: { id: 1 } });
    await addFacilityPhoto(7, file());
    expect(api.post).toHaveBeenCalledWith(
      "/facilities/7/photos",
      expect.any(FormData),
      { headers: { "Content-Type": "multipart/form-data" }, timeout: 60000 }
    );
    const body = api.post.mock.calls[0][1];
    expect(body.get("file").name).toBe("san-1.jpg");
  });

  it("xóa ảnh cơ sở: DELETE đúng endpoint", async () => {
    api.delete.mockResolvedValue({});
    await deleteFacilityPhoto(7, 12);
    expect(api.delete).toHaveBeenCalledWith("/facilities/7/photos/12");
  });

  it("thêm/xóa ảnh sân con dùng endpoint /courts", async () => {
    api.post.mockResolvedValue({});
    api.delete.mockResolvedValue({});
    await addCourtPhoto(3, file());
    await deleteCourtPhoto(3, 9);
    expect(api.post).toHaveBeenCalledWith("/courts/3/photos", expect.any(FormData), expect.anything());
    expect(api.delete).toHaveBeenCalledWith("/courts/3/photos/9");
  });

  it("thay ảnh đại diện: PUT đúng endpoint với một phần `file` multipart", async () => {
    api.put.mockResolvedValue({ data: { avatar_url: "https://r2/a.jpg" } });
    const res = await uploadMyAvatar(file());
    expect(res.data.avatar_url).toBe("https://r2/a.jpg");
    expect(api.put).toHaveBeenCalledWith(
      "/users/me/avatar",
      expect.any(FormData),
      { headers: { "Content-Type": "multipart/form-data" }, timeout: 60000 }
    );
    expect(api.put.mock.calls[0][1].get("file").name).toBe("san-1.jpg");
  });

  it("photoApiFor gom đúng API và giới hạn khớp backend", async () => {
    const facility = photoApiFor("facility");
    const court = photoApiFor("court");
    expect(facility.limit).toBe(FACILITY_PHOTO_LIMIT);
    expect(facility.limit).toBe(10);
    expect(court.limit).toBe(COURT_PHOTO_LIMIT);
    expect(court.limit).toBe(5);
    expect(facility.add).toBe(addFacilityPhoto);
    expect(court.remove).toBe(deleteCourtPhoto);

    // Avatar là ảnh đơn thay thế: không có endpoint xóa, không giới hạn số lượng.
    const avatar = photoApiFor("avatar");
    expect(avatar.limit).toBeNull();
    expect(avatar.remove).toBeNull();
    api.put.mockResolvedValue({ data: { avatar_url: "u" } });
    await avatar.add(42, file());
    expect(api.put).toHaveBeenCalledWith("/users/me/avatar", expect.any(FormData),
      { headers: { "Content-Type": "multipart/form-data" }, timeout: 60000 });

    expect(() => photoApiFor("unknown")).toThrow(/không hỗ trợ/);
  });
});
