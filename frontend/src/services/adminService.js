import api from "./api";

// GET /admin/users — tìm người dùng, phân trang, lọc role/can_topup (spec 5.4)
export const searchUsers = ({ search, role, canTopup, page = 1, limit = 10 } = {}) =>
  api.get("/admin/users", {
    params: {
      page,
      limit,
      ...(search ? { search } : {}),
      ...(role ? { role } : {}),
      ...(canTopup ? { can_topup: true } : {}),
    },
  });

// POST /admin/wallet-topups — admin cấp tiền vào ví người dùng (spec 5.3)
export const topupWallet = ({ user_id, amount, reason }) =>
  api.post("/admin/wallet-topups", { user_id, amount, reason });

// POST /admin/holidays — thêm ngày lễ mới (spec 2.10, admin only)
export const createHoliday = ({ name, holiday_date, recurring_yearly }) =>
  api.post("/admin/holidays", { name, holiday_date, recurring_yearly });

// GET /admin/dashboard — số liệu tổng quan (spec 5.6)
export const getAdminDashboard = () => api.get("/admin/dashboard");
// GET /admin/transactions — giao dịch ví, có lọc và phân trang (spec 5.5)
export const getAdminTransactions = ({ userId, type, fromDate, toDate, page = 1, limit = 10 } = {}) =>
  api.get("/admin/transactions", {
    params: {
      page,
      limit,
      ...(userId ? { user_id: userId } : {}),
      ...(type ? { type } : {}),
      ...(fromDate ? { from_date: fromDate } : {}),
      ...(toDate ? { to_date: toDate } : {}),
    },
  });