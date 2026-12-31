import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter, Outlet, Route, Routes } from "react-router-dom";
import FacilityDetailPage from "./FacilityDetailPage";
import { getFacility } from "../../services/facilityService";

vi.mock("../../services/facilityService", () => ({
  getFacility: vi.fn(),
}));

// PhotoUploader chỉ dùng cho ảnh cơ sở; stub để không chạm API ảnh thật.
vi.mock("../../components/PhotoUploader", () => ({
  default: () => <div data-testid="photo-up-facility" />,
}));

const COURT_A = {
  id: 1, facility_id: 9, name: "Sân A", sport_id: 1, court_type: "Thảm PVC",
  environment: "INDOOR", open_time: "06:00:00", close_time: "09:00:00", is_active: true,
};
const COURT_B = {
  id: 2, facility_id: 9, name: "Sân B", sport_id: 2, court_type: "Bê tông",
  environment: "OUTDOOR", open_time: "06:00:00", close_time: "09:00:00", is_active: true,
};
// Sân tạm ngưng: backend vẫn trả cho chủ cơ sở — bảng phải hiện và vẫn có link sửa.
const COURT_C = {
  id: 3, facility_id: 9, name: "Sân C", sport_id: 3, court_type: "Cỏ nhân tạo",
  environment: "OUTDOOR", open_time: "06:00:00", close_time: "09:00:00", is_active: false,
};

const FACILITY = {
  id: 9, owner_id: 2, name: "Cơ sở A", address: "238 Ba Tháng Hai",
  city: "Hồ Chí Minh", district: "Quận 10", latitude: null, longitude: null,
  open_time: "05:00:00", close_time: "23:00:00", description: "", photos: [],
  courts: [COURT_A, COURT_B, COURT_C],
};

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

describe("FacilityDetailPage – bảng sân con", () => {
  beforeEach(() => {
    getFacility.mockResolvedValue({ data: FACILITY });
  });

  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it("hiện đủ các sân trong bảng, kể cả sân tạm ngưng", async () => {
    setup();
    await openCourtsTab();

    for (const name of ["Sân A", "Sân B", "Sân C"]) {
      expect(screen.getByText(name)).toBeInTheDocument();
    }
  });

  it("mỗi dòng có link sửa tới /owner/courts/{id}/edit, kể cả sân tạm ngưng", async () => {
    setup();
    await openCourtsTab();

    for (const court of [COURT_A, COURT_B, COURT_C]) {
      const link = within(rowOf(court.name)).getByTitle("Sửa sân");
      expect(link).toHaveAttribute("href", `/owner/courts/${court.id}/edit`);
    }
  });
});
