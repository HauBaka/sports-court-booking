import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { vi } from "vitest";
import AdminHolidaysPage from "./AdminHolidaysPage";
import { getHolidays } from "../../services/pricingService";
import { createHoliday } from "../../services/adminService";

vi.mock("../../services/pricingService", () => ({
  getHolidays: vi.fn().mockResolvedValue({ data: [] }),
}));
vi.mock("../../services/adminService", () => ({
  createHoliday: vi.fn(),
}));

describe("AdminHolidaysPage – form validation", () => {
  test("1. Nhập ngày, không nhập tên → hiện lỗi 'Vui lòng nhập tên ngày lễ.'", async () => {
    render(<AdminHolidaysPage />);

    // Nhập ngày
    fireEvent.change(screen.getByLabelText("Ngày"), {
      target: { value: "2026-09-02" },
    });

    // Không nhập tên, submit luôn
    fireEvent.click(screen.getByRole("button", { name: "Thêm ngày lễ" }));

    await waitFor(() => {
      expect(screen.getByText("Vui lòng nhập tên ngày lễ.")).toBeInTheDocument();
    });
  });

  test("2. Nhập tên, không nhập ngày → hiện lỗi 'Vui lòng chọn ngày.'", async () => {
    render(<AdminHolidaysPage />);

    // Nhập tên ngày lễ
    fireEvent.change(screen.getByLabelText("Tên ngày lễ"), {
      target: { value: "Quốc khánh" },
    });

    // Không nhập ngày
    fireEvent.click(screen.getByRole("button", { name: "Thêm ngày lễ" }));

    await waitFor(() => {
      expect(screen.getByText("Vui lòng chọn ngày.")).toBeInTheDocument();
    });
  });
});

describe("AdminHolidaysPage – error state", () => {
  test("3. Nhấn 'Thử lại' → gọi lại getHolidays", async () => {
    // Lần đầu fetch thất bại để nút Thử lại hiện ra
    getHolidays.mockRejectedValueOnce(new Error("network error"));

    render(<AdminHolidaysPage />);

    // Chờ notice lỗi xuất hiện
    await waitFor(() => {
      expect(screen.getByText("Không tải được danh mục ngày lễ.")).toBeInTheDocument();
    });

    // Lần sau fetch thành công
    getHolidays.mockResolvedValueOnce({ data: [] });

    // Nhấn Thử lại
    fireEvent.click(screen.getByRole("button", { name: "Thử lại" }));

    // getHolidays đã được gọi 2 lần (lần đầu mount + lần sau nhấn Thử lại)
    await waitFor(() => {
      expect(getHolidays).toHaveBeenCalledTimes(2);
    });
  });
});

describe("AdminHolidaysPage – submit với recurring_yearly = false", () => {
  test("4. Tắt toggle 'Lặp lại hằng năm', nhập đủ thông tin, submit → thông báo thành công và badge 'Không' xuất hiện trong bảng", async () => {
    createHoliday.mockResolvedValueOnce({});

    // Sau khi submit, reload → getHolidays trả về ngày lễ mới với recurring_yearly: false
    getHolidays
      .mockResolvedValueOnce({ data: [] })                          
      .mockResolvedValueOnce({                                      
        data: [{ id: 1, name: "Tết Dương Lịch", holiday_date: "2026-01-01", recurring_yearly: false }],
      });

    render(<AdminHolidaysPage />);

    // Chờ component load xong
    await waitFor(() => {
      expect(screen.getByRole("button", { name: "Thêm ngày lễ" })).toBeEnabled();
    });

    // Tắt toggle "Lặp lại hằng năm"
    fireEvent.click(screen.getByRole("switch"));

    // Nhập tên và ngày
    fireEvent.change(screen.getByLabelText("Tên ngày lễ"), {
      target: { value: "Tết Dương Lịch" },
    });
    fireEvent.change(screen.getByLabelText("Ngày"), {
      target: { value: "2026-01-01" },
    });

    // Submit
    fireEvent.click(screen.getByRole("button", { name: "Thêm ngày lễ" }));

    // Hiện thông báo thành công
    await waitFor(() => {
      expect(screen.getByText("Đã thêm ngày lễ thành công.")).toBeInTheDocument();
    });

    // createHoliday được gọi với recurring_yearly: false
    expect(createHoliday).toHaveBeenCalledWith({
      name: "Tết Dương Lịch",
      holiday_date: "2026-01-01",
      recurring_yearly: false,
    });

    // Badge "Không" xuất hiện trong bảng
    await waitFor(() => {
      expect(screen.getByText("Không")).toBeInTheDocument();
    });
  });
});

describe("AdminHolidaysPage – empty state", () => {
  test("5. API trả về mảng rỗng → hiện 'Chưa có ngày lễ nào'", async () => {
    getHolidays.mockResolvedValueOnce({ data: [] });

    render(<AdminHolidaysPage />);

    await waitFor(() => {
      expect(screen.getByText("Chưa có ngày lễ nào")).toBeInTheDocument();
    });
  });
});

describe("AdminHolidaysPage – duplicate holiday", () => {
  test('6. Thêm ngày đã có trong danh sách → hiện lỗi "Ngày 2026-09-02 đã có trong danh sách ngày lễ."', async () => {
    // API trả lỗi 409 khi trùng ngày
    createHoliday.mockRejectedValueOnce({
      code: "HOLIDAY_DATE_EXISTS",
      message: "Ngày 2026-09-02 đã có trong danh sách ngày lễ.",
    });

    render(<AdminHolidaysPage />);

    // Chờ component load xong
    await waitFor(() => {
      expect(screen.getByRole("button", { name: "Thêm ngày lễ" })).toBeEnabled();
    });

    // Nhập tên và ngày trùng
    fireEvent.change(screen.getByLabelText("Tên ngày lễ"), {
      target: { value: "Quốc khánh" },
    });
    fireEvent.change(screen.getByLabelText("Ngày"), {
      target: { value: "2026-09-02" },
    });

    // Submit
    fireEvent.click(screen.getByRole("button", { name: "Thêm ngày lễ" }));

    // Hiện thông báo lỗi từ API
    await waitFor(() => {
      expect(
        screen.getByText("Ngày 2026-09-02 đã có trong danh sách ngày lễ.")
      ).toBeInTheDocument();
    });
  });
});

describe("AdminHolidaysPage – loading state", () => {
  test("7. Đang loading → hiện 5 hàng skeleton, mỗi hàng có 3 thanh giả", () => {
    // getHolidays trả về Promise chưa bao giờ resolve → component mãi ở trạng thái loading
    getHolidays.mockReturnValueOnce(new Promise(() => {}));

    render(<AdminHolidaysPage />);

    const rows = document.querySelectorAll(".skel-row");
    expect(rows).toHaveLength(5);

    rows.forEach((row) => {
      expect(row.querySelectorAll(".skel-line")).toHaveLength(3);
    });
  });
});

describe("AdminHolidaysPage – submit thành công", () => {
  test("8. Nhập tên và ngày, submit → hiện thông báo 'Đã thêm ngày lễ thành công.'", async () => {
    createHoliday.mockResolvedValueOnce({});

    render(<AdminHolidaysPage />);

    // Chờ component load xong
    await waitFor(() => {
      expect(screen.getByRole("button", { name: "Thêm ngày lễ" })).toBeEnabled();
    });

    // Nhập tên và ngày
    fireEvent.change(screen.getByLabelText("Tên ngày lễ"), {
      target: { value: "Quốc khánh" },
    });
    fireEvent.change(screen.getByLabelText("Ngày"), {
      target: { value: "2026-09-02" },
    });

    // Submit
    fireEvent.click(screen.getByRole("button", { name: "Thêm ngày lễ" }));

    // Hiện thông báo thành công
    await waitFor(() => {
      expect(screen.getByText("Đã thêm ngày lễ thành công.")).toBeInTheDocument();
    });
  });
});
