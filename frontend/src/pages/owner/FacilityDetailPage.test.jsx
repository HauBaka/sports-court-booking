import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter, Outlet, Route, Routes } from "react-router-dom";
import FacilityDetailPage from "./FacilityDetailPage";
import PhotoUploader from "../../components/PhotoUploader";
import { createCourt, getFacility } from "../../services/facilityService";
import { getCourt } from "../../services/courtService";

vi.mock("../../services/facilityService", () => ({
  getFacility: vi.fn(),
  createCourt: vi.fn(),
}));
vi.mock("../../services/courtService", () => ({
  getCourt: vi.fn(),
  updateCourt: vi.fn(),
  getCourtSlots: vi.fn(),
  updateSlotPrices: vi.fn(),
}));

/*
 * PhotoUploader được mock để có thể giữ lại đúng closure onChange mà trang render
 * cho từng sân, từ đó giả lập callback lạc hậu (upload/xóa/fetch về sau khi modal
 * đã đóng hoặc đã chuyển sang sân khác) mà không phụ thuộc DOM đã unmount.
 */
vi.mock("../../components/PhotoUploader", () => {
  const MockPhotoUploader = ({ kind, id, photos, onChange }) => {
    MockPhotoUploader.last = { kind, id, photos, onChange };
    return (
      <div data-testid={`photo-up-${kind}-${id}`}>
        <span>KHU_ANH</span>
        {photos.map((p) => (
          <p key={p.id}>{`ANH_${p.id}`}</p>
        ))}
      </div>
    );
  };
  return { default: MockPhotoUploader };
});

const COURT_A = {
  id: 1, facility_id: 9, name: "Sân A", sport_id: 1, court_type: "Thảm PVC",
  environment: "INDOOR", open_time: "06:00:00", close_time: "09:00:00", is_active: true,
};
const COURT_B = {
  id: 2, facility_id: 9, name: "Sân B", sport_id: 2, court_type: "Bê tông",
  environment: "OUTDOOR", open_time: "06:00:00", close_time: "09:00:00", is_active: true,
};
// Sân tạm ngưng: vẫn phải nằm trong bảng và mở sửa vẫn thấy đủ ảnh.
const COURT_C = {
  id: 3, facility_id: 9, name: "Sân C", sport_id: 3, court_type: "Cỏ nhân tạo",
  environment: "OUTDOOR", open_time: "06:00:00", close_time: "09:00:00", is_active: false,
};

const PHOTOS_A = [
  { id: 11, url: "u11", is_primary: true, sort_order: 0 },
  { id: 12, url: "u12", is_primary: false, sort_order: 1 },
];
const PHOTOS_B = [{ id: 21, url: "u21", is_primary: true, sort_order: 0 }];
// Bộ 5 ảnh đủ hạn mức COURT_PHOTO_LIMIT —modal sửa phải hiện đủ, không hiện "0 ảnh" rồi chặn upload thừa.
const PHOTOS_FIVE = [31, 32, 33, 34, 35].map((id, i) => ({
  id, url: `u${id}`, is_primary: i === 0, sort_order: i,
}));

const FACILITY = {
  id: 9, owner_id: 2, name: "Cơ sở A", address: "238 Ba Tháng Hai",
  city: "Hồ Chí Minh", district: "Quận 10", latitude: null, longitude: null,
  open_time: "05:00:00", close_time: "23:00:00", description: "", photos: [],
  courts: [COURT_A, COURT_B, COURT_C],
};

function deferred() {
  let resolve, reject;
  const promise = new Promise((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
}

function setup() {
  render(
    <MemoryRouter initialEntries={["/owner/facilities/9"]}>
      <Routes>
        <Route element={<Outlet context={{ user: { id: 2, role: "owner" } }} />}>
          <Route path="/owner/facilities/:id" element={<FacilityDetailPage />} />
        </Route>
      </Routes>
    </MemoryRouter>
  );
}

const openCourtsTab = async () => {
  await screen.findByText("Cơ sở A");
  fireEvent.click(screen.getByRole("tab", { name: /Sân con/ }));
};
const rowOf = (name) => screen.getByText(name).closest("tr");
const openEdit = (name) =>
  fireEvent.click(within(rowOf(name)).getByTitle("Sửa sân"));
const closeModal = () => fireEvent.click(screen.getByRole("button", { name: "Hủy" }));

describe("FacilityDetailPage – ảnh sân con trong modal sửa", () => {
  beforeEach(() => {
    getFacility.mockResolvedValue({ data: FACILITY });
    getCourt.mockImplementation((courtId) => {
      const byId = {
        1: { ...COURT_A, photos: PHOTOS_A },
        2: { ...COURT_B, photos: PHOTOS_B },
        3: { ...COURT_C, photos: PHOTOS_FIVE },
      };
      return Promise.resolve({ data: byId[courtId] });
    });
  });

  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it("kết quả upload/xóa ảnh của sân A không ghi vào modal đã đóng hay modal sân B", async () => {
    setup();
    await openCourtsTab();

    openEdit("Sân A");
    await screen.findByText("Sửa Sân A");
    await screen.findByText("ANH_11");
    // Closure onChange mà trang cấp cho uploader của sân A
    const staleFromA = PhotoUploader.last.onChange;

    closeModal();
    expect(screen.queryByText("Sửa Sân A")).not.toBeInTheDocument();

    // Callback của sân A về sau khi modal đã đóng: phải bị bỏ qua
    await act(async () => staleFromA([{ id: 99, url: "u99", is_primary: true }]));

    openEdit("Sân B");
    await screen.findByText("ANH_21");
    expect(screen.getByTestId("photo-up-court-2")).toBeInTheDocument();
    expect(screen.queryByTestId("photo-up-court-1")).not.toBeInTheDocument();
    expect(screen.queryByText("ANH_99")).not.toBeInTheDocument();
    expect(screen.getByText("ANH_21")).toBeInTheDocument();
  });

  it("callback của sân A bắn khi modal B đang mở thì bị bỏ qua; callback đúng sân vẫn ghi", async () => {
    setup();
    await openCourtsTab();

    openEdit("Sân A");
    await screen.findByText("ANH_11");
    const staleFromA = PhotoUploader.last.onChange;

    closeModal();
    openEdit("Sân B");
    await screen.findByText("ANH_21");
    const liveForB = PhotoUploader.last.onChange;
    expect(liveForB).not.toBe(staleFromA);

    await act(async () => staleFromA([{ id: 98, url: "u98" }]));
    expect(screen.queryByText("ANH_98")).not.toBeInTheDocument();
    expect(screen.getByText("ANH_21")).toBeInTheDocument();

    // Điều kiện ngược lại: uploader của chính sân B vẫn ghi được kết quả của nó
    await act(async () => liveForB([{ id: 77, url: "u77", is_primary: true }]));
    expect(screen.getByText("ANH_77")).toBeInTheDocument();
  });

  it("kết quả fetch ảnh về muộn của sân A không đè lên ảnh của modal B đang mở", async () => {
    const slowA = deferred();
    getCourt.mockImplementation((courtId) =>
      courtId === 1 ? slowA.promise : Promise.resolve({ data: { ...COURT_B, photos: PHOTOS_B } })
    );

    setup();
    await openCourtsTab();

    openEdit("Sân A");
    expect(screen.getByText("Đang tải ảnh của sân…")).toBeInTheDocument();
    expect(screen.queryByText("KHU_ANH")).not.toBeInTheDocument();

    closeModal();
    openEdit("Sân B");
    await screen.findByText("ANH_21");

    // Fetch của sân A về sau khi modal A đã đóng
    await act(async () => slowA.resolve({ data: { ...COURT_A, photos: PHOTOS_A } }));

    expect(screen.queryByText("ANH_11")).not.toBeInTheDocument();
    expect(screen.getByText("ANH_21")).toBeInTheDocument();
    expect(screen.queryByText("Đang tải ảnh của sân…")).not.toBeInTheDocument();
  });

  it("tải ảnh lỗi: hiện thông báo kèm nút Thử lại, không hiện khung thêm ảnh, form vẫn dùng được", async () => {
    // Lần đầu lỗi mạng, lần thử lại trả đủ 5 ảnh của chính sân đang mở
    let calls = 0;
    getCourt.mockImplementation(() => {
      calls += 1;
      return calls === 1
        ? Promise.reject({ code: "NETWORK_ERROR", message: "Mất kết nối." })
        : Promise.resolve({ data: { ...COURT_A, photos: PHOTOS_FIVE } });
    });

    setup();
    await openCourtsTab();

    openEdit("Sân A");
    expect(await screen.findByText("Không tải được ảnh của sân này.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Thử lại" })).toBeInTheDocument();

    // Chưa có dữ liệu ảnh thì không render uploader (không có nút thêm ảnh / "0 ảnh" giả)
    expect(screen.queryByText("KHU_ANH")).not.toBeInTheDocument();
    expect(screen.queryByTestId("photo-up-court-1")).not.toBeInTheDocument();

    // Phần sửa thông tin sân không bị ảnh hưởng
    expect(screen.getByLabelText("Tên sân")).toHaveValue("Sân A");

    // Thử lại thành công thì uploader hiện lên với đủ ảnh thật của sân
    fireEvent.click(screen.getByRole("button", { name: "Thử lại" }));
    for (const id of [31, 32, 33, 34, 35]) {
      await screen.findByText(`ANH_${id}`);
    }
    expect(screen.getByText("KHU_ANH")).toBeInTheDocument();
    expect(screen.queryByText("Không tải được ảnh của sân này.")).not.toBeInTheDocument();
    expect(getCourt).toHaveBeenCalledTimes(2);
    expect(getCourt).toHaveBeenCalledWith(1);
  });

  it("sân tạm ngưng vẫn nằm trong bảng và mở sửa vẫn thấy đủ ảnh", async () => {
    setup();
    await openCourtsTab();

    expect(screen.getByText("Sân C")).toBeInTheDocument();
    openEdit("Sân C");
    await screen.findByText("Sửa Sân C");
    expect(screen.getByTestId("photo-up-court-3")).toBeInTheDocument();
    for (const id of [31, 32, 33, 34, 35]) {
      expect(screen.getByText(`ANH_${id}`)).toBeInTheDocument();
    }
  });
});
