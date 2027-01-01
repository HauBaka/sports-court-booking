import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import OwnerWalletPage from "./OwnerWalletPage";
import { getMyTransactions, getMyWallet } from "../../services/walletService";

vi.mock("../../services/walletService", () => ({
    getMyWallet: vi.fn(),
    getMyTransactions: vi.fn(),
}));

const tx = (over = {}) => ({
    id: 501,
    type: "SETTLE",
    amount: 150000,
    balance_after: 650000,
    related_booking_id: 120,
    created_at: "2026-12-07T17:10:00Z",
    ...over,
});

const list = (data, meta = {}) => ({
    data,
    meta: { page: 1, limit: 20, total: data.length, total_pages: data.length ? 1 : 0,
    ...meta },
});

function setup(balance = 650000){
    getMyWallet.mockResolvedValue({data: { wallet_id: 3, user_id: 3, balance}});
    return render(<OwnerWalletPage />);
}

describe("OwnerWalletPage", () => {
    afterEach(() => {
        cleanup();
        vi.clearAllMocks();
    });
    // nhóm 1: loading skeleton, hiển thị số dư thật (spec 5.1) và không hiện không thống kê giả Zero-Math
    it("1. hiện skeleton khi đang tải, sau đó hiện đúng số dư ví và ẩn thống kê giả",
        async () => {
            let resolveTx;
            getMyTransactions.mockReturnValue(new Promise((res) => {resolveTx = res;}));
            const { container } = setup();
            expect(container.querySelectorAll(".skel-row").length).toBeGreaterThan(0);

            resolveTx(list([tx()]));
            expect(await screen.findByRole("listitem")).toBeInTheDocument();
            expect(screen.getByLabelText("Số dư")).toHaveTextContent("650.000 ₫");
            expect(screen.queryByText("Đã đặt cọc")).not.toBeInTheDocument();
            expect(screen.queryByText("Được hoàn lại")).not.toBeInTheDocument();
        });
    // nhóm 2: tham số gọi API mặc định khi mở trang
    it("2. lần đầu gọi API ví và giao dịch ở trang 1, limit 20, không lọc loại",
    async () => {
        getMyTransactions.mockResolvedValue(list([tx()]));
        setup();
        await screen.findByRole("listitem");

        expect(getMyWallet).toHaveBeenCalledTimes(1);
        expect(getMyTransactions).toHaveBeenCalledWith({ type: "", page: 1, limit: 20});
    });
    // nhóm 3: Danh sách nút lọc đủ 5 loại giao dịch theo spec 5.2 & FR-22
    it("3. hiện đủ 5 loại nút lọc bằng tiếng việt theo TX_TYPE_LABEL",
    async() => {
        getMyTransactions.mockResolvedValue(list([tx()]));
        setup();
        await screen.findByRole("listitem");

        const group = screen.getByRole("group", { name: "Lọc theo loại giao dịch"});
        const labels = within(group).getAllByRole("button").map((b) => b.textContent);
        expect(labels).toEqual([
            "Tất cả",
            "Nạp tiền",
            "Đặt cọc",
            "Hoàn cọc",
            "Bồi thường",
            "Quyết toán",
        ]);
    });
    // Nhóm 4: đấu tiền (+/-) suy từ type khi amount luôn dương và hiển thị
    it("4. suy đúng dấu +/- từ loại giao dịch (amount luôn dương) và hiện số dư sau",
    async() => {
        getMyTransactions.mockResolvedValue(
            list([
                tx({ id: 501, type: "SETTLE", amount: 150000, balance_after: 650000 }),
                tx({ id: 502, type: "FORFEIT", amount: 45000, balance_after: 695000}),
                tx({ id: 503, type: "DEPOSIT", amount: 81000, balance_after: 6140000}),
                tx ({ id: 504, type: "REFUND", amount: 40500, balance_after: 654600}),
            ])
        );
        setup(654500);

        const rows = await screen.findAllByRole("listitem");
        expect(rows[0]).toHaveTextContent("+150.000 ₫");
        expect(rows[0]).toHaveTextContent("Số dư sau: 650.000 ₫");
        
        expect(rows[1]).toHaveTextContent("+45.000 ₫");
        expect(rows[1]).toHaveTextContent("Số dư sau: 695.000 ₫");

        expect(rows[2]).toHaveTextContent("−81.000 ₫");
        expect(rows[2]).toHaveTextContent("Số dư sau: 6.140.000 ₫");

        expect(rows[3]).toHaveTextContent("+40.500 ₫");
    });
    // Nhóm 5: Đổi giờ UTC sang giờ Việt Nam (UTC+7) và ẩn/hiện mã đơn liên quan
    it("5. đổi created_at từ UTC sang giờ Việt Nam và chỉ hiện mã đơn khi có related_booking_id",
        async() => {
            getMyTransactions.mockResolvedValue(
                list([
                    tx({ id: 501, type: "SETTLE", related_booking_id: 120, created_at: "2026-12-07T17:10:00Z"}),
                    tx({ id: 502, type: "TOPUP", related_booking_id: null, created_at: null}),
                
                ])
            );
            setup();
            const rows = await screen.findAllByRole("listitem");
            expect(rows[0]).toHaveTextContent("T3 08/12 · 00:10");
            expect(rows[0]).toHaveTextContent("Đơn #120");
            
            expect(rows[1]).toHaveTextContent("Nạp tiền");
            expect(rows[1]).not.toHaveTextContent("Đơn #");
        });
        // Nhóm 6: Đổi bộ lọc loại giao dịch phải gọi lại API với type mới và reset về trang 1
        it("6. đang ở trang 2 mà chọn bộ lọc loại thì gọi API với type mới và quay về trang 1",
        async() => {
            getMyTransactions.mockResolvedValue(list([tx()], { page: 1, total: 45,
            total_pages: 3}));
            setup();
            await screen.findByRole("listitem");

            fireEvent.click(screen.getByRole("button", { name: "Trang sau"}));
            await waitFor(() => 
                expect(getMyTransactions).toHaveBeenLastCalledWith({ type: "", page: 2, limit: 20})
        );
        const group = screen.getByRole("group", { name: "Lọc theo loại giao dịch"});
        fireEvent.click(within(group).getByRole("button", { name: "Quyết toán" }));
        await waitFor(() =>
            expect(getMyTransactions).toHaveBeenLastCalledWith({ type: "SETTLE", page: 1, limit: 20})
    );  
        });
    // Nhóm 7: Phân trang (ẩn khi 1 trang, chuyển trang sau / trước và khóa nút ở biên)
    it("7. phân trang: ẩn khi chỉ có 1 trang, chuyển trang trước/sau và khóa đúng nút biên",
    async() => {
        getMyTransactions.mockResolvedValueOnce(list([tx()], { page: 1, total: 1, total_pages: 1 }));
        const { unmount } = setup();
        await screen.findByRole("listitem");
        expect(screen.queryByRole("navigation", { name: "Phân trang giao dịch"})).not.toBeInTheDocument();
        unmount();

        getMyTransactions.mockResolvedValue(list([tx()], { page: 1, total: 25, total_pages: 2}));
        setup();
        await screen.findByRole("listitem");

        expect(screen.getByRole("button", { name: "Trang trước" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Trang sau" })).not.toBeDisabled();
    expect(screen.getByText("1–20 / 25")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Trang sau" }));
    expect(await screen.findByText("21–25 / 25")).toBeInTheDocument();
    expect(getMyTransactions).toHaveBeenLastCalledWith({ type: "", page: 2, limit: 20 });
    expect(screen.getByRole("button", { name: "Trang sau" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Trang trước" })).not.toBeDisabled();

    fireEvent.click(screen.getByRole("button", { name: "Trang trước" }));
    expect(await screen.findByText("1–20 / 25")).toBeInTheDocument();
    expect(getMyTransactions).toHaveBeenLastCalledWith({ type: "", page: 1, limit: 20 });
    expect(screen.getByRole("button", { name: "Trang trước" })).toBeDisabled();
});
    // Nhóm 8: Danh sách rỗng, lỗi mạng và bấm thử lại
    it("8. xử lý danh sách rỗng, hiện lại lỗi khi API thất bại và bấm thử lại để phục hồi",
    async() => {
        getMyTransactions.mockResolvedValueOnce(list([]));
        const { unmount } = setup();
        expect(await screen.findByText("Chưa có giao dịch nào")).toBeInTheDocument();
        unmount();

        getMyWallet.mockRejectedValueOnce(new Error("Lỗi ví"));
        getMyTransactions.mockRejectedValueOnce({ code: "NETWORK_ERROR", message: "Mất kết nối máy chủ."});
        getMyTransactions.mockResolvedValueOnce(list([tx()]));
        render(<OwnerWalletPage />);

        expect(await screen.findByRole("alert")).toHaveTextContent("Mất kết nối máy chủ.");
        expect(screen.getByLabelText("Số dư")).toHaveTextContent("—");

        getMyWallet.mockResolvedValueOnce({ data: {wallet_id: 3, user_id: 3, balance: 650000}});
        fireEvent.click(screen.getByRole("button", { name: "Thử lại"}));

        expect(await screen.findByRole("listitem")).toBeInTheDocument();
        await waitFor(() => expect(screen.getByLabelText("Số dư")).toHaveTextContent("650.000 ₫"));
        expect(getMyTransactions).toHaveBeenCalledTimes(3);
    });
});  
