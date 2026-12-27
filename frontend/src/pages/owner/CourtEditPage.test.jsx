import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { Link, MemoryRouter, Outlet, Route, Routes } from "react-router-dom";
import CourtEditPage from "./CourtEditPage";
import { getCourt, getCourtSlots, updateCourt, updateSlotPrices } from "../../services/courtService";
import { getFacility } from "../../services/facilityService";

vi.mock("../../services/courtService", () => ({
  getCourt: vi.fn(),
  getCourtSlots: vi.fn(),
  updateCourt: vi.fn(),
  updateSlotPrices: vi.fn(),
}));
vi.mock("../../services/facilityService", () => ({ getFacility: vi.fn() }));

const COURT = {
  id: 5,
  facility_id: 9,
  name: "Sân 1",
  sport_id: 1,
  court_type: "STANDARD",
  environment: "INDOOR",
  open_time: "06:00:00",
  close_time: "09:00:00",
  is_active: true,
};
const FACILITY = { id: 9, owner_id: 1, name: "Cơ sở A", open_time: "05:00:00", close_time: "23:00:00" };
const SLOTS = [
  { time_slot_id: 1, start_time: "06:00", end_time: "07:00", base_price: 100000, status: "AVAILABLE" },
  { time_slot_id: 2, start_time: "07:00", end_time: "08:00", base_price: 120000, status: "AVAILABLE" },
  { time_slot_id: 3, start_time: "08:00", end_time: "09:00", base_price: 150000, status: "BOOKED" },
];

function setup() {
  render(
    <MemoryRouter initialEntries={["/owner/courts/5/edit"]}>
      <Routes>
        <Route
          element={
            <>
              {/* Giả lập sidebar của layout chủ sân: link nằm ngoài CourtEditPage */}
              <nav><Link to="/owner/bookings">Lịch đặt theo ngày</Link></nav>
              <Outlet context={{ user: { id: 1 } }} />
            </>
          }
        >
          <Route path="/owner/courts/:courtId/edit" element={<CourtEditPage />} />
          <Route path="/owner/bookings" element={<p>TRANG_LICH</p>} />
        </Route>
        <Route path="/owner/facilities/:id" element={<p>TRANG_CO_SO</p>} />
      </Routes>
    </MemoryRouter>
  );
}
const sidebarLink = () => screen.getByRole("link", { name: "Lịch đặt theo ngày" });
const priceInput = (range) => screen.getByLabelText(`Giá mới ${range}`);
const typePrice = (range, value) => fireEvent.change(priceInput(range), { target: { value } });
const savePrices = () => fireEvent.click(screen.getByRole("button", { name: "Lưu bảng giá" }));
const saveCourt = () => fireEvent.click(screen.getByRole("button", { name: "Lưu sân" }));
const rowOf = (range) => screen.getByText(range).closest("tr");

describe("CourtEditPage – bảng giá theo khung giờ", () => {
  beforeEach(() => {
    getCourt.mockResolvedValue({ data: COURT });
    getFacility.mockResolvedValue({ data: FACILITY });
    getCourtSlots.mockResolvedValue({ data: { court_id: 5, date: "2026-12-17", slots: SLOTS } });
  });

  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it("hiện từng khung giờ với giá hiện tại và ô nhập", async () => {
    setup();
    await screen.findByText("06:00–07:00");

    expect(getCourtSlots).toHaveBeenCalledWith(5, expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/));
    expect(within(rowOf("06:00–07:00")).getByText(/100\.000/)).toBeInTheDocument();
    expect(within(rowOf("08:00–09:00")).getByText(/150\.000/)).toBeInTheDocument();
    expect(priceInput("07:00–08:00")).toHaveValue("120000");
    // Ô text (không phải number) để cuộn chuột không đổi giá
    expect(priceInput("07:00–08:00")).toHaveAttribute("type", "text");
    expect(priceInput("07:00–08:00")).toHaveAttribute("inputmode", "numeric");
  });

  it("nhắc rõ đơn đã đặt giữ giá cũ", async () => {
    setup();
    await screen.findByText("06:00–07:00");
    expect(screen.getByText(/đơn đã đặt vẫn giữ giá cũ/i)).toBeInTheDocument();
  });

  it("chỉ gửi các khung giờ đã đổi giá", async () => {
    updateSlotPrices.mockResolvedValue({ data: { court_id: 5, slots: [{ time_slot_id: 2, base_price: 130000 }] } });
    setup();
    await screen.findByText("06:00–07:00");

    typePrice("07:00–08:00", "130000");
    savePrices();

    await waitFor(() =>
      expect(updateSlotPrices).toHaveBeenCalledWith(5, [{ time_slot_id: 2, base_price: 130000 }])
    );
  });

  it("không gọi API khi chưa đổi giá nào", async () => {
    setup();
    await screen.findByText("06:00–07:00");

    savePrices();

    expect(await screen.findByText("Chưa có khung giờ nào đổi giá.")).toBeInTheDocument();
    expect(updateSlotPrices).not.toHaveBeenCalled();
  });

  it("chặn giá âm ngay tại ô nhập, không gọi API", async () => {
    setup();
    await screen.findByText("06:00–07:00");

    typePrice("06:00–07:00", "-5000");
    savePrices();

    expect(await within(rowOf("06:00–07:00")).findByText("Giá không được âm.")).toBeInTheDocument();
    expect(priceInput("06:00–07:00")).toHaveAttribute("aria-invalid", "true");
    expect(updateSlotPrices).not.toHaveBeenCalled();
  });

  it("chặn giá quá trần 10.000.000 ₫ ngay tại ô nhập", async () => {
    setup();
    await screen.findByText("06:00–07:00");

    typePrice("06:00–07:00", "10000001");
    savePrices();

    expect(await within(rowOf("06:00–07:00")).findByText("Giá tối đa 10.000.000 ₫.")).toBeInTheDocument();
    expect(updateSlotPrices).not.toHaveBeenCalled();
  });

  it("hiện lỗi giá từ API (422) cạnh đúng ô theo chỉ số trong mảng gửi đi", async () => {
    updateSlotPrices.mockRejectedValue({
      code: "VALIDATION_ERROR",
      message: "Dữ liệu gửi lên không hợp lệ.",
      details: [{ field: "1.base_price", issue: "Input should be less than or equal to 10000000" }],
    });
    setup();
    await screen.findByText("06:00–07:00");

    typePrice("06:00–07:00", "110000");
    typePrice("08:00–09:00", "900000");
    savePrices();

    // Phần tử thứ 2 trong mảng gửi đi là khung 08:00–09:00
    expect(await within(rowOf("08:00–09:00")).findByText("Giá tối đa 10.000.000 ₫.")).toBeInTheDocument();
    expect(priceInput("08:00–09:00")).toHaveAttribute("aria-invalid", "true");
    expect(priceInput("06:00–07:00")).toHaveAttribute("aria-invalid", "false");
  });

  it("đổi lỗi giá âm từ API sang tiếng Việt", async () => {
    updateSlotPrices.mockRejectedValue({
      code: "VALIDATION_ERROR",
      message: "Dữ liệu gửi lên không hợp lệ.",
      details: [{ field: "0.base_price", issue: "Input should be greater than or equal to 0" }],
    });
    setup();
    await screen.findByText("06:00–07:00");

    typePrice("07:00–08:00", "0");
    savePrices();

    expect(await within(rowOf("07:00–08:00")).findByText("Giá không được âm.")).toBeInTheDocument();
  });

  it("hiện lỗi khung giờ không thuộc sân cạnh đúng ô", async () => {
    updateSlotPrices.mockRejectedValue({
      code: "VALIDATION_ERROR",
      message: "Danh sách khung giờ không hợp lệ.",
      details: [{ field: "0.time_slot_id", issue: "Khung giờ 3 không thuộc sân này." }],
    });
    setup();
    await screen.findByText("06:00–07:00");

    typePrice("08:00–09:00", "160000");
    savePrices();

    expect(await within(rowOf("08:00–09:00")).findByText("Khung giờ 3 không thuộc sân này.")).toBeInTheDocument();
  });

  it("lỗi không gắn được vào ô nào thì hiện thông báo chung", async () => {
    updateSlotPrices.mockRejectedValue({ code: "NETWORK_ERROR", message: "Không thể kết nối đến máy chủ." });
    setup();
    await screen.findByText("06:00–07:00");

    typePrice("06:00–07:00", "110000");
    savePrices();

    expect(await screen.findByText("Không thể kết nối đến máy chủ.")).toBeInTheDocument();
  });

  it("lưu xong thì cập nhật cột giá hiện tại", async () => {
    updateSlotPrices.mockResolvedValue({
      success: true,
      data: { court_id: 5, slots: [{ time_slot_id: 1, base_price: 180000 }] },
    });
    setup();
    await screen.findByText("06:00–07:00");

    typePrice("06:00–07:00", "180000");
    savePrices();

    expect(await screen.findByText("Đã lưu giá mới cho 1 khung giờ.")).toBeInTheDocument();
    expect(within(rowOf("06:00–07:00")).getByText(/180\.000/)).toBeInTheDocument();
  });

  it("báo lỗi khi không tải được bảng giá, phần sửa sân vẫn dùng được", async () => {
    getCourtSlots.mockRejectedValue({ code: "NETWORK_ERROR", message: "x" });
    setup();

    expect(await screen.findByText("Không tải được bảng giá theo khung giờ.")).toBeInTheDocument();
    expect(screen.getByLabelText("Tên sân")).toHaveValue("Sân 1");
    expect(screen.getByRole("button", { name: "Lưu bảng giá" })).toBeDisabled();
  });

  it("chặn giá có chữ ngay tại ô nhập", async () => {
    setup();
    await screen.findByText("06:00–07:00");

    typePrice("06:00–07:00", "120k");
    savePrices();

    expect(await within(rowOf("06:00–07:00")).findByText("Giá phải là số nguyên.")).toBeInTheDocument();
    expect(updateSlotPrices).not.toHaveBeenCalled();
  });
});

describe("CourtEditPage – giá có dấu ngăn nghìn", () => {
  beforeEach(() => {
    getCourt.mockResolvedValue({ data: COURT });
    getFacility.mockResolvedValue({ data: FACILITY });
    getCourtSlots.mockResolvedValue({ data: { court_id: 5, date: "2026-12-17", slots: SLOTS } });
    updateSlotPrices.mockResolvedValue({ data: { court_id: 5, slots: [] } });
  });

  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it.each([
    ["100.000", 100000],
    ["100,000", 100000],
    ["1.500.000", 1500000],
  ])("gõ %s thì gửi %d", async (typed, expected) => {
    setup();
    await screen.findByText("06:00–07:00");

    typePrice("07:00–08:00", typed);
    savePrices();

    await waitFor(() =>
      expect(updateSlotPrices).toHaveBeenCalledWith(5, [{ time_slot_id: 2, base_price: expected }])
    );
  });

  it.each(["100.5", "1.00", "10.000.00", "1000.000"])("gõ %s vẫn báo lỗi", async (typed) => {
    setup();
    await screen.findByText("06:00–07:00");

    typePrice("07:00–08:00", typed);
    savePrices();

    expect(await within(rowOf("07:00–08:00")).findByText("Giá phải là số nguyên.")).toBeInTheDocument();
    expect(updateSlotPrices).not.toHaveBeenCalled();
  });

  it("gõ lại đúng giá hiện tại có dấu chấm thì coi như chưa đổi", async () => {
    setup();
    await screen.findByText("06:00–07:00");

    typePrice("06:00–07:00", "100.000");

    expect(screen.queryByText("Có giá chưa lưu")).not.toBeInTheDocument();
  });
});

describe("CourtEditPage – nhắc giá chưa lưu và chặn đóng tab", () => {
  beforeEach(() => {
    getCourt.mockResolvedValue({ data: COURT });
    getFacility.mockResolvedValue({ data: FACILITY });
    getCourtSlots.mockResolvedValue({ data: { court_id: 5, date: "2026-12-17", slots: SLOTS } });
    updateSlotPrices.mockResolvedValue({ data: { court_id: 5, slots: [{ time_slot_id: 2, base_price: 177000 }] } });
  });

  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  // Trả về true nếu trang chặn đóng tab / tải lại
  const fireBeforeUnload = () => {
    const ev = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(ev);
    return ev.defaultPrevented;
  };

  it("hiện 'Có giá chưa lưu' khi sửa giá, ẩn sau khi lưu", async () => {
    setup();
    await screen.findByText("06:00–07:00");
    expect(screen.queryByText("Có giá chưa lưu")).not.toBeInTheDocument();

    typePrice("07:00–08:00", "177000");
    expect(screen.getByText("Có giá chưa lưu")).toBeInTheDocument();

    savePrices();
    await screen.findByText("Đã lưu giá mới cho 1 khung giờ.");
    expect(screen.queryByText("Có giá chưa lưu")).not.toBeInTheDocument();
  });

  it("chặn đóng tab khi còn giá chưa lưu, thôi chặn khi đã lưu", async () => {
    setup();
    await screen.findByText("06:00–07:00");
    expect(fireBeforeUnload()).toBe(false);

    typePrice("07:00–08:00", "177000");
    expect(fireBeforeUnload()).toBe(true);

    savePrices();
    await screen.findByText("Đã lưu giá mới cho 1 khung giờ.");
    expect(fireBeforeUnload()).toBe(false);
  });

  it("gỡ chặn đóng tab khi rời khỏi trang", async () => {
    setup();
    await screen.findByText("06:00–07:00");
    typePrice("07:00–08:00", "177000");

    cleanup();
    expect(fireBeforeUnload()).toBe(false);
  });
});

describe("CourtEditPage – Lưu sân khi bảng giá chưa lưu", () => {
  beforeEach(() => {
    getCourt.mockResolvedValue({ data: COURT });
    getFacility.mockResolvedValue({ data: FACILITY });
    getCourtSlots.mockResolvedValue({ data: { court_id: 5, date: "2026-12-17", slots: SLOTS } });
    updateCourt.mockResolvedValue({ data: COURT });
  });

  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
    vi.restoreAllMocks();
  });

  it("không hỏi khi bảng giá không có thay đổi", async () => {
    const confirm = vi.spyOn(window, "confirm");
    setup();
    await screen.findByText("06:00–07:00");

    saveCourt();

    expect(await screen.findByText("TRANG_CO_SO")).toBeInTheDocument();
    expect(confirm).not.toHaveBeenCalled();
    expect(updateCourt).toHaveBeenCalled();
  });

  it("hỏi xác nhận, chọn Hủy thì ở lại và giữ giá đang nhập", async () => {
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    setup();
    await screen.findByText("06:00–07:00");

    typePrice("07:00–08:00", "177000");
    saveCourt();

    expect(confirm).toHaveBeenCalledWith(expect.stringMatching(/chưa lưu/));
    expect(updateCourt).not.toHaveBeenCalled();
    expect(priceInput("07:00–08:00")).toHaveValue("177000");
    expect(screen.queryByText("TRANG_CO_SO")).not.toBeInTheDocument();
  });

  it("hỏi xác nhận, đồng ý thì lưu sân và chuyển trang", async () => {
    vi.spyOn(window, "confirm").mockReturnValue(true);
    setup();
    await screen.findByText("06:00–07:00");

    typePrice("07:00–08:00", "177000");
    saveCourt();

    expect(await screen.findByText("TRANG_CO_SO")).toBeInTheDocument();
    expect(updateCourt).toHaveBeenCalled();
  });

  it("không hỏi nữa sau khi đã lưu bảng giá", async () => {
    const confirm = vi.spyOn(window, "confirm");
    updateSlotPrices.mockResolvedValue({ data: { court_id: 5, slots: [{ time_slot_id: 2, base_price: 177000 }] } });
    setup();
    await screen.findByText("06:00–07:00");

    typePrice("07:00–08:00", "177000");
    savePrices();
    await screen.findByText("Đã lưu giá mới cho 1 khung giờ.");
    saveCourt();

    expect(await screen.findByText("TRANG_CO_SO")).toBeInTheDocument();
    expect(confirm).not.toHaveBeenCalled();
  });

  it.each([
    ["nút Hủy", () => screen.getByRole("link", { name: "Hủy" })],
    ["link về cơ sở", () => screen.getByRole("link", { name: /Cơ sở A/ })],
  ])("%s: hỏi xác nhận, chọn Hủy thì ở lại và giữ giá đang nhập", async (_, getLink) => {
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    setup();
    await screen.findByText("06:00–07:00");

    typePrice("07:00–08:00", "177000");
    fireEvent.click(getLink());

    expect(confirm).toHaveBeenCalledWith(expect.stringMatching(/chưa lưu/));
    expect(screen.queryByText("TRANG_CO_SO")).not.toBeInTheDocument();
    expect(priceInput("07:00–08:00")).toHaveValue("177000");
  });

  it("nút Hủy: đồng ý thì rời trang", async () => {
    vi.spyOn(window, "confirm").mockReturnValue(true);
    setup();
    await screen.findByText("06:00–07:00");

    typePrice("07:00–08:00", "177000");
    fireEvent.click(screen.getByRole("link", { name: "Hủy" }));

    expect(await screen.findByText("TRANG_CO_SO")).toBeInTheDocument();
  });

  it("nút Hủy: không có thay đổi thì rời trang luôn, không hỏi", async () => {
    const confirm = vi.spyOn(window, "confirm");
    setup();
    await screen.findByText("06:00–07:00");

    fireEvent.click(screen.getByRole("link", { name: "Hủy" }));

    expect(await screen.findByText("TRANG_CO_SO")).toBeInTheDocument();
    expect(confirm).not.toHaveBeenCalled();
  });
});
describe("CourtEditPage – rời trang bằng link ngoài trang khi giá chưa lưu", () => {
  beforeEach(() => {
    getCourt.mockResolvedValue({ data: COURT });
    getFacility.mockResolvedValue({ data: FACILITY });
    getCourtSlots.mockResolvedValue({ data: { court_id: 5, date: "2026-12-17", slots: SLOTS } });
    updateSlotPrices.mockResolvedValue({ data: { court_id: 5, slots: [{ time_slot_id: 1, base_price: 123000 }] } });
  });

  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
    vi.restoreAllMocks();
  });

  it("link sidebar: chọn ở lại thì giữ giá, chỉ hỏi một lần", async () => {
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    setup();
    await screen.findByText("06:00–07:00");

    typePrice("06:00–07:00", "123000");
    fireEvent.click(sidebarLink());

    expect(confirm).toHaveBeenCalledTimes(1);
    expect(screen.queryByText("TRANG_LICH")).not.toBeInTheDocument();
    expect(priceInput("06:00–07:00")).toHaveValue("123000");
  });

  it("link sidebar: đồng ý thì rời trang", async () => {
    vi.spyOn(window, "confirm").mockReturnValue(true);
    setup();
    await screen.findByText("06:00–07:00");

    typePrice("06:00–07:00", "123000");
    fireEvent.click(sidebarLink());

    expect(await screen.findByText("TRANG_LICH")).toBeInTheDocument();
  });

  it("link sidebar: không có giá chưa lưu thì rời luôn, không hỏi", async () => {
    const confirm = vi.spyOn(window, "confirm");
    setup();
    await screen.findByText("06:00–07:00");

    fireEvent.click(sidebarLink());

    expect(await screen.findByText("TRANG_LICH")).toBeInTheDocument();
    expect(confirm).not.toHaveBeenCalled();
  });

  it("đã lưu bảng giá thì bấm link không hỏi nữa", async () => {
    const confirm = vi.spyOn(window, "confirm");
    setup();
    await screen.findByText("06:00–07:00");

    typePrice("06:00–07:00", "123000");
    savePrices();
    await screen.findByText("Đã lưu giá mới cho 1 khung giờ.");
    fireEvent.click(sidebarLink());

    expect(await screen.findByText("TRANG_LICH")).toBeInTheDocument();
    expect(confirm).not.toHaveBeenCalled();
  });

  it("nút Hủy: đồng ý thì chỉ hỏi một lần rồi rời trang", async () => {
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(true);
    setup();
    await screen.findByText("06:00–07:00");

    typePrice("06:00–07:00", "123000");
    fireEvent.click(screen.getByRole("link", { name: "Hủy" }));

    expect(await screen.findByText("TRANG_CO_SO")).toBeInTheDocument();
    expect(confirm).toHaveBeenCalledTimes(1);
  });

  it("sân tạm ngưng: hiện 'Bật lại sân để sửa giá', không gọi API lấy khung giờ", async () => {
    getCourt.mockResolvedValue({ data: { ...COURT, is_active: false } });
    setup();

    expect(await screen.findByText("Bật lại sân để sửa giá.")).toBeInTheDocument();
    expect(screen.queryByText("Không tải được bảng giá theo khung giờ.")).not.toBeInTheDocument();
    expect(getCourtSlots).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Lưu bảng giá" })).toBeDisabled();
  });
});