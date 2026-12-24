/**
 * OwnerPricingPage — test suite
 *
 * 1. Lỗi giờ: lưu PEAK_HOUR 20:00–17:00 → hiện lỗi; sửa giờ kết thúc → lỗi biến mất.
 * 2. Lỗi WEEKEND: lưu chưa chọn thứ → hiện lỗi; đổi loại → lỗi biến mất.
 * 3. Payload: day_of_week và holiday_id gửi đúng số nguyên, không phải 0.
 * 4. apiErrorMessage: parse details 422 từ backend thành câu lỗi rõ ràng.
 * 5. updField: chỉ xóa lỗi của dòng vừa sửa, không xóa lỗi dòng khác.
 */
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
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
const FACILITY_B = { id: 2, name: "Sân B" };

/* Rule WEEKEND hợp lệ của Sân B */
const weekendSat = {
  name: "Thứ Bảy", rule_type: "WEEKEND", multiplier: 1.40,
  start_time: null, end_time: null, day_of_week: 6, holiday_id: null,
};

/* Promise tự resolve/reject bằng tay để giả lập request chậm */
function deferred() {
  let resolve, reject;
  const promise = new Promise((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
}

const saveBtn = () => screen.getByRole("button", { name: /Lưu bảng giá/ });
const submitForm = (container) => fireEvent.submit(container.querySelector("form"));
/* ── Test 1: lỗi giờ xóa khi sửa giờ kết thúc ──────────────── */
describe("Lỗi 1 — lỗi giờ biến mất khi sửa giờ kết thúc", () => {
  it("hiện lỗi giờ khi lưu 20:00–17:00", async () => {
    mockBase([reversedPeakRule]);
    const { container } = setup();
    await waitForLoad();

    fireEvent.click(screen.getByRole("button", { name: /Lưu bảng giá/ }));

    /* Lỗi hiện ở span.field__err trong dòng (không dùng findByText vì banner cùng text) */
    await waitFor(() => {
      const spans = container.querySelectorAll("span.field__err");
      expect(Array.from(spans).some((s) => s.textContent.includes("Giờ kết thúc phải sau giờ bắt đầu."))).toBe(true);
    });
    expect(savePricingRules).not.toHaveBeenCalled();
  });

  it("lỗi giờ biến mất sau khi sửa giờ kết thúc thành 22:00", async () => {
    mockBase([reversedPeakRule]);
    const { container } = setup();
    await waitForLoad();

    fireEvent.click(screen.getByRole("button", { name: /Lưu bảng giá/ }));
    await waitFor(() => {
      const spans = container.querySelectorAll("span.field__err");
      expect(Array.from(spans).some((s) => s.textContent.includes("Giờ kết thúc phải sau giờ bắt đầu."))).toBe(true);
    });

    selectOption(container, "17:00", "22:00");

    await waitFor(() => {
      expect(container.querySelectorAll("span.field__err").length).toBe(0);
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

    await waitFor(() => {
      const spans = container.querySelectorAll("span.field__err");
      expect(Array.from(spans).some((s) => /Vui lòng chọn thứ áp dụng/.test(s.textContent))).toBe(true);
    });
    expect(savePricingRules).not.toHaveBeenCalled();
  });

  it("lỗi WEEKEND biến mất sau khi đổi loại sang Giờ cao điểm", async () => {
    mockBase([weekendNoDay]);
    const { container } = setup();
    await waitForLoad();

    fireEvent.click(screen.getByRole("button", { name: /Lưu bảng giá/ }));
    await waitFor(() => {
      const spans = container.querySelectorAll("span.field__err");
      expect(Array.from(spans).some((s) => /Vui lòng chọn thứ áp dụng/.test(s.textContent))).toBe(true);
    });

    selectOption(container, "Cuối tuần", "Giờ cao điểm");

    await waitFor(() => {
      expect(container.querySelectorAll("span.field__err").length).toBe(0);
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
});

/* ── Test 4: nạp WEEKEND day_of_week: 7 từ API rồi lưu ─────────
   Phủ đồng thời:
   - rulesFromApi giữ đúng số 7 (không bị rỗng)
   - payload gửi lên day_of_week: 7 (không phải 0)
   - Chủ Nhật (7) được xử lý đúng như Thứ Bảy (6)
─────────────────────────────────────────────────────────────── */
describe("Payload — nạp WEEKEND từ API rồi lưu thẳng", () => {
  it("nạp day_of_week: 7 rồi lưu, gửi đúng day_of_week: 7", async () => {
    const sundayRule = {
      name: "Cuối tuần — Chủ Nhật", rule_type: "WEEKEND", multiplier: 1.40,
      start_time: null, end_time: null,
      day_of_week: 7, holiday_id: null,
    };
    mockBase([sundayRule]);
    setup();
    await waitForLoad();

    fireEvent.click(screen.getByRole("button", { name: /Lưu bảng giá/ }));

    await waitFor(() => expect(savePricingRules).toHaveBeenCalled());

    const [, rulesArr] = savePricingRules.mock.calls[0];
    const wr = rulesArr.find((r) => r.rule_type === "WEEKEND");
    expect(wr).toBeDefined();
    expect(wr.day_of_week).toBe(7);
    expect(typeof wr.day_of_week).toBe("number");
  });
});

/* ── Test 5: quy tắc ngày lễ ────────────────────────────────────
   Phủ holiday_id: nạp từ API rồi lưu phải gửi đúng số, không phải 0.
─────────────────────────────────────────────────────────────── */
describe("Payload — quy tắc ngày lễ (HOLIDAY)", () => {
  it("nạp holiday_id: 1 từ API rồi lưu, gửi đúng holiday_id: 1", async () => {
    const holidayRule = {
      name: "Tết Dương Lịch", rule_type: "HOLIDAY", multiplier: 1.50,
      start_time: null, end_time: null,
      day_of_week: null, holiday_id: 1,
    };
    listMyFacilities.mockResolvedValue([FACILITY]);
    getHolidays.mockResolvedValue({ data: [{ id: 1, name: "Tết Dương Lịch", holiday_date: "2026-01-01" }] });
    getPricingRules.mockResolvedValue({ data: { rules: [holidayRule] } });
    savePricingRules.mockResolvedValue({ data: {} });

    setup();
    await waitForLoad();

    fireEvent.click(screen.getByRole("button", { name: /Lưu bảng giá/ }));

    await waitFor(() => expect(savePricingRules).toHaveBeenCalled());

    const [, rulesArr] = savePricingRules.mock.calls[0];
    const hr = rulesArr.find((r) => r.rule_type === "HOLIDAY");
    expect(hr).toBeDefined();
    expect(hr.holiday_id).toBe(1);
    expect(typeof hr.holiday_id).toBe("number");
  });
});

/* ── Test 6: apiErrorMessage ─────────────────────────────────────
   Phủ hàm parse lỗi 422 từ backend.
─────────────────────────────────────────────────────────────── */
describe("apiErrorMessage — hiện chi tiết lỗi 422 từ backend", () => {
  it("hiện câu lỗi kèm tên quy tắc và trường khi backend trả details", async () => {
    mockBase([{
      name: "Cuối tuần", rule_type: "WEEKEND", multiplier: 1.40,
      start_time: null, end_time: null,
      day_of_week: 6, holiday_id: null,
    }]);
    savePricingRules.mockRejectedValue({
      message: "Dữ liệu gửi lên không hợp lệ.",
      details: [{ field: "rules.0.day_of_week", issue: "Value error, WEEKEND cần day_of_week" }],
    });

    setup();
    await waitForLoad();

    fireEvent.click(screen.getByRole("button", { name: /Lưu bảng giá/ }));

    /* Phải hiện "Quy tắc 1 (thứ áp dụng): WEEKEND cần day_of_week" */
    expect(await screen.findByText(/Quy tắc 1/)).toBeTruthy();
    expect(screen.getByText(/thứ áp dụng/)).toBeTruthy();
    expect(screen.getByText(/WEEKEND cần day_of_week/)).toBeTruthy();
  });

  it("prefix 'Value error,' bị strip khỏi câu lỗi", async () => {
    mockBase([{
      name: "Cuối tuần", rule_type: "WEEKEND", multiplier: 1.40,
      start_time: null, end_time: null,
      day_of_week: 6, holiday_id: null,
    }]);
    savePricingRules.mockRejectedValue({
      message: "Dữ liệu gửi lên không hợp lệ.",
      details: [{ field: "rules.0.day_of_week", issue: "Value error, WEEKEND cần day_of_week" }],
    });

    setup();
    await waitForLoad();

    fireEvent.click(screen.getByRole("button", { name: /Lưu bảng giá/ }));

    await screen.findByText(/Quy tắc 1/);
    expect(screen.queryByText(/Value error,/)).toBeNull();
  });

  it("hiện err.message khi details rỗng", async () => {
    mockBase([peakRule]);
    savePricingRules.mockRejectedValue({
      message: "Lỗi máy chủ.",
      details: [],
    });

    setup();
    await waitForLoad();

    fireEvent.click(screen.getByRole("button", { name: /Lưu bảng giá/ }));

    expect(await screen.findByText("Lỗi máy chủ.")).toBeTruthy();
  });
});

/* ── Test 7: chỉ xóa lỗi của dòng vừa sửa ──────────────────────
   Hai dòng cùng có lỗi; sửa dòng 1 không được xóa lỗi dòng 2.
─────────────────────────────────────────────────────────────── */
describe("updField — chỉ xóa lỗi của dòng vừa sửa", () => {
  it("lỗi dòng 2 còn nguyên sau khi sửa dòng 1", async () => {
    /* Hai rule WEEKEND đều chưa chọn thứ */
    mockBase([weekendNoDay, { ...weekendNoDay }]);
    const { container } = setup();
    await waitForLoad();

    /* Trigger validate — cả hai dòng đều lỗi */
    fireEvent.click(screen.getByRole("button", { name: /Lưu bảng giá/ }));
    await waitFor(() => {
      expect(container.querySelectorAll("span.field__err")).toHaveLength(2);
    });

    /* Sửa dòng 1: chọn Thứ Bảy cho Select đầu tiên hiện "-- Chọn thứ --" */
    const firstChonThu = Array.from(container.querySelectorAll("button.sel")).find(
      (b) => b.textContent.trim() === "-- Chọn thứ --"
    );
    fireEvent.click(firstChonThu);
    const thuBayOpt = Array.from(document.querySelectorAll("[role='option']")).find(
      (el) => el.textContent.trim() === "Thứ Bảy"
    );
    fireEvent.mouseDown(thuBayOpt);

    /* Dòng 2 vẫn còn lỗi */
    await waitFor(() => {
      expect(container.querySelectorAll("span.field__err")).toHaveLength(1);
    });
  });
});

/* ── Test 8: resetName — đổi thứ thì tên được sinh lại ─────────
   Nạp WEEKEND day_of_week: 7 có tên cũ, đổi sang Thứ Sáu (5),
   lưu → day_of_week: 5 và name không còn là tên cũ.
─────────────────────────────────────────────────────────────── */
describe("resetName — đổi thứ sinh lại tên", () => {
  it("đổi day_of_week: 7 sang Thứ Sáu, payload gửi day_of_week: 5 và tên mới", async () => {
    const sundayRule = {
      name: "Cuối tuần — Chủ Nhật CS1", rule_type: "WEEKEND", multiplier: 1.40,
      start_time: null, end_time: null,
      day_of_week: 7, holiday_id: null,
    };
    mockBase([sundayRule]);
    const { container } = setup();
    await waitForLoad();

    /* Đổi thứ từ "Chủ Nhật" sang "Thứ Sáu" */
    selectOption(container, "Chủ Nhật", "Thứ Sáu");

    fireEvent.click(screen.getByRole("button", { name: /Lưu bảng giá/ }));

    await waitFor(() => expect(savePricingRules).toHaveBeenCalled());

    const [, rulesArr] = savePricingRules.mock.calls[0];
    const wr = rulesArr[0];
    expect(wr.day_of_week).toBe(5);
    expect(wr.name).not.toBe("Cuối tuần — Chủ Nhật CS1");
  });
});

/* ── Test 9: resetName — đổi giờ hoặc đổi ngày lễ thì tên được sinh lại ── */
describe("resetName — đổi giờ, đổi ngày lễ sinh lại tên", () => {
  it("đổi giờ kết thúc 21:00 sang 22:00, tên cũ có khung giờ không còn", async () => {
    mockBase([{ ...peakRule, name: "Giờ vàng (17h–21h)" }]);
    const { container } = setup();
    await waitForLoad();

    selectOption(container, "21:00", "22:00");

    fireEvent.click(screen.getByRole("button", { name: /Lưu bảng giá/ }));

    await waitFor(() => expect(savePricingRules).toHaveBeenCalled());

    const [, rulesArr] = savePricingRules.mock.calls[0];
    expect(rulesArr[0].end_time).toBe("22:00:00");
    expect(rulesArr[0].name).not.toBe("Giờ vàng (17h–21h)");
  });

  it("đổi ngày lễ, tên ngày lễ cũ không còn", async () => {
    mockBase([{
      name: "Ngày lễ Tết Dương Lịch", rule_type: "HOLIDAY", multiplier: 1.50,
      start_time: null, end_time: null, day_of_week: null, holiday_id: 1,
    }]);
    getHolidays.mockResolvedValue({ data: [
      { id: 1, name: "Tết Dương Lịch",    holiday_date: "2027-01-01" },
      { id: 2, name: "Giỗ Tổ Hùng Vương", holiday_date: "2027-04-06" },
    ] });

    const { container } = setup();
    await waitForLoad();

    selectOption(container, "Tết Dương Lịch (2027-01-01)", "Giỗ Tổ Hùng Vương (2027-04-06)");

    fireEvent.click(screen.getByRole("button", { name: /Lưu bảng giá/ }));

    await waitFor(() => expect(savePricingRules).toHaveBeenCalled());

    const [, rulesArr] = savePricingRules.mock.calls[0];
    expect(rulesArr[0].holiday_id).toBe(2);
    expect(rulesArr[0].name).not.toBe("Ngày lễ Tết Dương Lịch");
  });
});

/* ── Test 10: banner lỗi đếm theo số dòng còn lỗi ── */
describe("banner — đếm số quy tắc còn lỗi", () => {
  it("2 dòng lỗi rồi sửa 1 dòng, banner giảm từ 2 còn 1", async () => {
    mockBase([weekendNoDay, { ...weekendNoDay }]);
    const { container } = setup();
    await waitForLoad();

    fireEvent.click(screen.getByRole("button", { name: /Lưu bảng giá/ }));

    expect(await screen.findByText(/Còn 2 quy tắc chưa hợp lệ/)).toBeTruthy();

    selectOption(container, "-- Chọn thứ --", "Thứ Bảy");

    expect(await screen.findByText(/Còn 1 quy tắc chưa hợp lệ/)).toBeTruthy();
  });
});

/* ── Test 11: đổi cơ sở thì xóa lỗi của cơ sở trước ── */
describe("đổi cơ sở — xóa lỗi cũ", () => {
  it("lỗi ở Sân A không còn sau khi chuyển sang Sân B", async () => {
    mockBase([weekendNoDay]);
    listMyFacilities.mockResolvedValue([FACILITY, { id: 2, name: "Sân B" }]);

    const { container } = setup();
    await waitForLoad();

    fireEvent.click(screen.getByRole("button", { name: /Lưu bảng giá/ }));

    await waitFor(() => expect(container.querySelector(".notice--danger")).not.toBeNull());

    getPricingRules.mockResolvedValue({ data: { rules: [peakRule] } });

    selectOption(container, "Sân A", "Sân B");

    await waitFor(() => expect(getPricingRules).toHaveBeenCalledWith(2));
    await waitFor(() => expect(container.querySelector(".notice--danger")).toBeNull());
  });
});
describe("SCB-357 — tải quy tắc lỗi", () => {
  it("tải lần đầu lỗi: hiện thông báo, không hiện 'Chưa có quy tắc', khóa Lưu", async () => {
    mockBase();
    getPricingRules.mockRejectedValue(new Error("network"));
    const { container } = setup();

    expect(await screen.findByText(/Không tải được bảng giá/)).toBeTruthy();
    expect(screen.queryByText(/Chưa có quy tắc/)).toBeNull();
    expect(saveBtn().disabled).toBe(true);

    submitForm(container);
    expect(savePricingRules).not.toHaveBeenCalled();
  });

  it("đổi Sân A sang Sân B, Sân B tải lỗi: không giữ quy tắc Sân A, khóa Lưu", async () => {
    mockBase();
    listMyFacilities.mockResolvedValue([FACILITY, FACILITY_B]);
    getPricingRules.mockImplementation((id) =>
      id === 1 ? Promise.resolve({ data: { rules: [peakRule] } })
               : Promise.reject(new Error("network")));
    const { container } = setup();
    await waitForLoad();
    expect(container.querySelectorAll("li.rule").length).toBe(1);

    selectOption(container, "Sân A", "Sân B");

    expect(await screen.findByText(/Không tải được bảng giá/)).toBeTruthy();
    expect(container.querySelectorAll("li.rule").length).toBe(0);
    expect(saveBtn().disabled).toBe(true);

    submitForm(container);
    expect(savePricingRules).not.toHaveBeenCalled();
  });

  it("bấm Thử lại thì tải lại và mở khóa Lưu", async () => {
    mockBase();
    getPricingRules
      .mockRejectedValueOnce(new Error("network"))
      .mockResolvedValueOnce({ data: { rules: [peakRule] } });
    setup();

    fireEvent.click(await screen.findByRole("button", { name: "Thử lại" }));

    await waitForLoad();
    expect(saveBtn().disabled).toBe(false);
  });

  it("tải ngày lễ lỗi thì hiện thông báo", async () => {
    mockBase();
    getHolidays.mockRejectedValue(new Error("network"));
    setup();

    expect(await screen.findByText(/Không tải được danh sách ngày lễ/)).toBeTruthy();
  });
});

describe("SCB-357 — tải quy tắc chậm", () => {
  it("đổi sang Sân B khi đang tải: khóa Lưu, không ghi đè Sân B", async () => {
    mockBase();
    listMyFacilities.mockResolvedValue([FACILITY, FACILITY_B]);
    const d2 = deferred();
    getPricingRules.mockImplementation((id) =>
      id === 1 ? Promise.resolve({ data: { rules: [peakRule] } }) : d2.promise);
    const { container } = setup();
    await waitForLoad();

    selectOption(container, "Sân A", "Sân B");
    await waitFor(() => expect(getPricingRules).toHaveBeenCalledWith(2));

    expect(saveBtn().disabled).toBe(true);
    submitForm(container);
    expect(savePricingRules).not.toHaveBeenCalled();

    await act(async () => { d2.resolve({ data: { rules: [weekendSat] } }); });
  });

  it("chọn Sân B rồi quay lại Sân A ngay, phản hồi Sân B về sau: vẫn hiện và lưu quy tắc Sân A", async () => {
    mockBase();
    listMyFacilities.mockResolvedValue([FACILITY, FACILITY_B]);
    const d2 = deferred();
    getPricingRules.mockImplementation((id) =>
      id === 1 ? Promise.resolve({ data: { rules: [peakRule] } }) : d2.promise);
    const { container } = setup();
    await waitForLoad();

    selectOption(container, "Sân A", "Sân B");
    await waitFor(() => expect(getPricingRules).toHaveBeenCalledWith(2));
    selectOption(container, "Sân B", "Sân A");
    await waitFor(() => expect(getPricingRules).toHaveBeenCalledTimes(3));
    await waitForLoad();

    /* Phản hồi Sân B về muộn: phải bị bỏ qua */
    await act(async () => { d2.resolve({ data: { rules: [weekendSat] } }); });

    fireEvent.click(saveBtn());

    await waitFor(() => expect(savePricingRules).toHaveBeenCalledTimes(1));
    const [facId, payload] = savePricingRules.mock.calls[0];
    expect(facId).toBe(1);
    expect(payload).toHaveLength(1);
    expect(payload[0].rule_type).toBe("PEAK_HOUR");
  });
});
