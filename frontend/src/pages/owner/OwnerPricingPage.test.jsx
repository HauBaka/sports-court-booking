/**
 * OwnerPricingPage — kiểm tra ba lỗi đã sửa:
 *
 * 1. Lỗi giờ còn hiện sau khi sửa giờ kết thúc
 *    - Lưu PEAK_HOUR với 20:00–17:00 → hiện "Giờ kết thúc phải sau giờ bắt đầu."
 *    - Sửa giờ kết thúc thành 22:00 → lỗi biến mất, không gọi savePricingRules lần đầu.
 *
 * 2. Lỗi WEEKEND còn hiện sau khi đổi loại sang Giờ cao điểm
 *    - Lưu WEEKEND chưa chọn thứ → hiện "Vui lòng chọn thứ áp dụng".
 *    - Đổi loại quy tắc sang Giờ cao điểm → lỗi biến mất.
 *
 * 3. Payload day_of_week gửi đúng số, không phải 0
 *    - Thêm rule WEEKEND, chọn Thứ Bảy (6) → savePricingRules được gọi với day_of_week: 6.
 */
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes, Outlet } from "react-router-dom";
import OwnerPricingPage from "./OwnerPricingPage";
import { listMyFacilities } from "../../services/facilityService";
import { getHolidays, getPricingRules, savePricingRules } from "../../services/pricingService";

vi.mock("../../services/facilityService", () => ({ listMyFacilities: vi.fn() }));
vi.mock("../../services/pricingService", () => ({
  getHolidays:      vi.fn(),
  getPricingRules:  vi.fn(),
  savePricingRules: vi.fn(),
}));

/* jsdom không implement scrollIntoView — mock để Select không throw */
beforeAll(() => {
  Element.prototype.scrollIntoView = vi.fn();
});

/* ── Helpers ──────────────────────────────────────────────────── */

/* Wrapper cung cấp useOutletContext({ user }) */
function OwnerLayout() {
  return <Outlet context={{ user: { id: 1 } }} />;
}

function setup() {
  return render(
    <MemoryRouter initialEntries={["/owner/pricing"]}>
      <Routes>
        <Route element={<OwnerLayout />}>
          <Route path="/owner/pricing" element={<OwnerPricingPage />} />
        </Route>
      </Routes>
    </MemoryRouter>
  );
}

/* Mở dropdown của Select (custom component dùng button + listbox) và chọn option theo text */
function selectOption(container, triggerLabel, optionText) {
  /* Tìm nút Select hiện đang hiển thị triggerLabel rồi click để mở listbox */
  const btn = Array.from(container.querySelectorAll("button.sel")).find(
    (b) => b.textContent.trim() === triggerLabel
  );
  fireEvent.click(btn);
  /* Click option trong listbox */
  const option = Array.from(document.querySelectorAll("[role='option']")).find(
    (el) => el.textContent.trim() === optionText
  );
  fireEvent.mouseDown(option);
}

const FACILITY = { id: 1, name: "Sân A" };

/* Rule PEAK_HOUR hợp lệ từ API */
const peakRule = {
  name: "Giờ vàng", rule_type: "PEAK_HOUR", multiplier: 1.30,
  start_time: "17:00:00", end_time: "21:00:00",
  day_of_week: null, holiday_id: null,
};

/* Rule PEAK_HOUR ngược giờ từ API (20:00–17:00) */
const reversedPeakRule = {
  name: "Giờ lỗi", rule_type: "PEAK_HOUR", multiplier: 1.30,
  start_time: "20:00:00", end_time: "17:00:00",
  day_of_week: null, holiday_id: null,
};

/* Rule WEEKEND chưa có thứ (tạo thủ công qua API) */
const weekendNoDay = {
  name: "Cuối tuần", rule_type: "WEEKEND", multiplier: 1.40,
  start_time: null, end_time: null,
  day_of_week: null, holiday_id: null,
};

afterEach(() => { cleanup(); vi.clearAllMocks(); });

/* ── Thiết lập chung ──────────────────────────────────────────── */
function mockBase(rules = []) {
  listMyFacilities.mockResolvedValue([FACILITY]);
  getHolidays.mockResolvedValue({ data: [] });
  getPricingRules.mockResolvedValue({ data: { rules } });
  savePricingRules.mockResolvedValue({ data: {} });
}

/* Chờ trang load xong (spinner biến mất, section quy tắc hiện) */
async function waitForLoad() {
  await screen.findByText("Quy tắc hệ số");
}

/* ── Test 1: lỗi giờ xóa khi sửa giờ kết thúc ──────────────── */
describe("Lỗi 1 — lỗi giờ biến mất khi sửa giờ kết thúc", () => {
  it("hiện lỗi giờ khi lưu 20:00–17:00", async () => {
    mockBase([reversedPeakRule]);
    const { container } = setup();
    await waitForLoad();

    fireEvent.click(screen.getByRole("button", { name: /Lưu bảng giá/ }));

    expect(await screen.findByText("Giờ kết thúc phải sau giờ bắt đầu.")).toBeTruthy();
    expect(savePricingRules).not.toHaveBeenCalled();
  });

  it("lỗi giờ biến mất sau khi sửa giờ kết thúc thành 22:00", async () => {
    mockBase([reversedPeakRule]);
    const { container } = setup();
    await waitForLoad();

    /* Trigger validate để lỗi hiện */
    fireEvent.click(screen.getByRole("button", { name: /Lưu bảng giá/ }));
    await screen.findByText("Giờ kết thúc phải sau giờ bắt đầu.");

    /* Sửa giờ kết thúc → "17:00" đang hiển thị (end_time từ API bị slice thành "17:00") */
    selectOption(container, "17:00", "22:00");

    await waitFor(() => {
      expect(screen.queryByText("Giờ kết thúc phải sau giờ bắt đầu.")).toBeNull();
    });
  });
});

/* ── Test 2: lỗi WEEKEND xóa khi đổi loại ───────────────────── */
describe("Lỗi 2 — lỗi WEEKEND biến mất khi đổi loại sang Giờ cao điểm", () => {
  it("hiện lỗi khi lưu WEEKEND chưa chọn thứ", async () => {
    mockBase([weekendNoDay]);
    const { container } = setup();
    await waitForLoad();

    fireEvent.click(screen.getByRole("button", { name: /Lưu bảng giá/ }));

    expect(await screen.findByText(/Vui lòng chọn thứ áp dụng/)).toBeTruthy();
    expect(savePricingRules).not.toHaveBeenCalled();
  });

  it("lỗi WEEKEND biến mất sau khi đổi loại sang Giờ cao điểm", async () => {
    mockBase([weekendNoDay]);
    const { container } = setup();
    await waitForLoad();

    /* Trigger validate */
    fireEvent.click(screen.getByRole("button", { name: /Lưu bảng giá/ }));
    await screen.findByText(/Vui lòng chọn thứ áp dụng/);

    /* Đổi loại từ "Cuối tuần" sang "Giờ cao điểm" */
    selectOption(container, "Cuối tuần", "Giờ cao điểm");

    await waitFor(() => {
      expect(screen.queryByText(/Vui lòng chọn thứ áp dụng/)).toBeNull();
    });
  });
});

/* ── Test 3: payload day_of_week đúng số ─────────────────────── */
describe("Payload — day_of_week gửi đúng số nguyên", () => {
  it("lưu WEEKEND chọn Thứ Bảy gửi day_of_week: 6", async () => {
    mockBase([peakRule]);
    const { container } = setup();
    await waitForLoad();

    /* Thêm quy tắc mới */
    fireEvent.click(screen.getByRole("button", { name: /Thêm quy tắc/ }));

    /* Đổi loại quy tắc mới sang Cuối tuần — dòng mới có loại "Giờ cao điểm" */
    const selBtns = container.querySelectorAll("button.sel");
    /* Nút loại của dòng mới là nút sel cuối cùng hiện "Giờ cao điểm" */
    const ruleTypeBtn = Array.from(selBtns).reverse().find(
      (b) => b.textContent.trim() === "Giờ cao điểm"
    );
    fireEvent.click(ruleTypeBtn);
    const cuoiTuanOpt = Array.from(document.querySelectorAll("[role='option']")).find(
      (el) => el.textContent.trim() === "Cuối tuần"
    );
    fireEvent.mouseDown(cuoiTuanOpt);

    /* Chọn Thứ Bảy */
    selectOption(container, "-- Chọn thứ --", "Thứ Bảy");

    /* Lưu */
    fireEvent.click(screen.getByRole("button", { name: /Lưu bảng giá/ }));

    await waitFor(() => expect(savePricingRules).toHaveBeenCalled());

    const [, rulesArr] = savePricingRules.mock.calls[0];
    const weekendRule = rulesArr.find((r) => r.rule_type === "WEEKEND");
    expect(weekendRule).toBeDefined();
    expect(weekendRule.day_of_week).toBe(6);
  });

  it("day_of_week không phải 0 khi chọn Thứ Bảy", async () => {
    mockBase([]);
    const { container } = setup();
    await waitForLoad();

    fireEvent.click(screen.getByRole("button", { name: /Thêm quy tắc/ }));

    /* Đổi loại sang Cuối tuần */
    const ruleTypeBtn = Array.from(container.querySelectorAll("button.sel")).reverse().find(
      (b) => b.textContent.trim() === "Giờ cao điểm"
    );
    fireEvent.click(ruleTypeBtn);
    const opt = Array.from(document.querySelectorAll("[role='option']")).find(
      (el) => el.textContent.trim() === "Cuối tuần"
    );
    fireEvent.mouseDown(opt);

    /* Chọn Thứ Bảy */
    selectOption(container, "-- Chọn thứ --", "Thứ Bảy");

    fireEvent.click(screen.getByRole("button", { name: /Lưu bảng giá/ }));

    await waitFor(() => expect(savePricingRules).toHaveBeenCalled());

    const [, rulesArr] = savePricingRules.mock.calls[0];
    const wr = rulesArr.find((r) => r.rule_type === "WEEKEND");
    expect(wr.day_of_week).not.toBe(0);
    expect(typeof wr.day_of_week).toBe("number");
  });
});
