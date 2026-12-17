import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, Outlet, Route, Routes } from "react-router-dom";
import CourtEditPage from "./CourtEditPage";
import { getCourt, getCourtSlots, updateSlotPrices } from "../../services/courtService";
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
        <Route element={<Outlet context={{ user: { id: 1 } }} />}>
          <Route path="/owner/courts/:courtId/edit" element={<CourtEditPage />} />
        </Route>
      </Routes>
    </MemoryRouter>
  );
}

const priceInput = (range) => screen.getByLabelText(`Giá mới ${range}`);
const typePrice = (range, value) => fireEvent.change(priceInput(range), { target: { value } });
const savePrices = () => fireEvent.click(screen.getByRole("button", { name: "Lưu bảng giá" }));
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
    expect(priceInput("07:00–08:00")).toHaveValue(120000);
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
});
