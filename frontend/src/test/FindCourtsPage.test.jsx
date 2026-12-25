import { render, screen, waitFor, act, fireEvent } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { MemoryRouter } from "react-router-dom";
import axios from "axios";
import FindCourtsPage from "../pages/customer/FindCourtsPage";

// ── Mock listFacilities ──────────────────────────────────────────
vi.mock("../services/facilityService", () => ({
  listFacilities: vi.fn(),
}));
import { listFacilities } from "../services/facilityService";

// ── Mock react-leaflet (jsdom không có canvas / WebGL) ──────────
vi.mock("react-leaflet", () => ({
  MapContainer: vi.fn(() => <div data-testid="map" />),
  TileLayer:    () => null,
  Marker:       () => null,
  Popup:        () => null,
  Circle:       () => null,
  useMap:       () => ({ setView: vi.fn(), getZoom: () => 12 }),
}));

// ── Mock leaflet ─────────────────────────────────────────────────
vi.mock("leaflet", () => {
  const divIcon = vi.fn(() => ({}));
  const Icon = { Default: { prototype: {}, mergeOptions: vi.fn() } };
  return { default: { divIcon, Icon }, divIcon, Icon };
});

// ── Dữ liệu mẫu ─────────────────────────────────────────────────
const FAC_A = {
  id: 1, name: "Sân A", address: "123 Lê Lợi", city: "Hồ Chí Minh",
  district: "Quận 1", latitude: 10.776, longitude: 106.700,
  min_price: 80000, max_price: 120000, total_courts: 4,
  avg_rating: 4.5, review_count: 10, distance_km: null,
};
const FAC_B = {
  id: 2, name: "Sân B", address: "456 Trần Hưng Đạo", city: "Hồ Chí Minh",
  district: "Quận 5", latitude: 10.750, longitude: 106.680,
  min_price: 60000, max_price: null, total_courts: 2,
  avg_rating: null, review_count: 0, distance_km: 2.34,
};

const PAGE_META = { page: 1, limit: 10, total: 2, total_pages: 1 };

function makeResponse(data, meta = PAGE_META) {
  return { success: true, data, meta };
}

// ── Render helper ────────────────────────────────────────────────
function renderPage() {
  return render(
    <MemoryRouter>
      <FindCourtsPage />
    </MemoryRouter>
  );
}

// ── Geolocation helpers ──────────────────────────────────────────
function mockGeoSuccess(lat = 10.7769, lng = 106.7009) {
  vi.spyOn(navigator.geolocation, "getCurrentPosition").mockImplementation(
    (success) => success({ coords: { latitude: lat, longitude: lng } })
  );
}

function mockGeoError(code = 1) {
  vi.spyOn(navigator.geolocation, "getCurrentPosition").mockImplementation(
    (_success, error) => {
      const err = { code, PERMISSION_DENIED: 1, POSITION_UNAVAILABLE: 2, TIMEOUT: 3 };
      error(err);
    }
  );
}

// ─────────────────────────────────────────────────────────────────

beforeEach(() => {
  listFacilities.mockResolvedValue(makeResponse([FAC_A, FAC_B]));
  // jsdom không có geolocation — tạo stub tối thiểu
  if (!navigator.geolocation) {
    Object.defineProperty(navigator, "geolocation", {
      value: { getCurrentPosition: vi.fn() },
      configurable: true,
    });
  }
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers(); // đảm bảo fake timers không rò sang test sau
});

// ─────────────────────────────────────────────────────────────────
//  1. Render ban đầu
// ─────────────────────────────────────────────────────────────────
describe("Render ban đầu", () => {
  it("gọi listFacilities khi mount (không có tham số vị trí)", async () => {
    renderPage();
    await waitFor(() => expect(listFacilities).toHaveBeenCalledTimes(1));
    const [query] = listFacilities.mock.calls[0];
    expect(query).not.toHaveProperty("lat");
    expect(query).not.toHaveProperty("lng");
    expect(query).not.toHaveProperty("radius_km");
  });

  it("hiển thị danh sách sân sau khi load", async () => {
    renderPage();
    await waitFor(() => expect(screen.getByText("Sân A")).toBeInTheDocument());
    expect(screen.getByText("Sân B")).toBeInTheDocument();
  });

  it("hiển thị nút Gần tôi", async () => {
    renderPage();
    expect(screen.getByRole("button", { name: /gần tôi/i })).toBeInTheDocument();
  });

  it("không hiển thị chip bán kính khi chưa bật", async () => {
    renderPage();
    expect(screen.queryByRole("button", { name: "3 km" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "5 km" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "10 km" })).not.toBeInTheDocument();
  });
});

// ─────────────────────────────────────────────────────────────────
//  2. Bật chế độ Gần tôi – thành công
// ─────────────────────────────────────────────────────────────────
describe("Bật Gần tôi – định vị thành công", () => {
  it("gọi getCurrentPosition khi nhấn nút", async () => {
    mockGeoSuccess();
    renderPage();
    await waitFor(() => screen.getByText("Sân A")); // đợi load xong

    await userEvent.click(screen.getByRole("button", { name: /gần tôi/i }));
    expect(navigator.geolocation.getCurrentPosition).toHaveBeenCalledTimes(1);
  });

  it("gọi listFacilities với lat, lng, radius_km sau khi định vị", async () => {
    mockGeoSuccess(10.7769, 106.7009);
    renderPage();
    await waitFor(() => screen.getByText("Sân A"));

    listFacilities.mockClear();
    await userEvent.click(screen.getByRole("button", { name: /gần tôi/i }));

    await waitFor(() => expect(listFacilities).toHaveBeenCalledTimes(1));
    const [query] = listFacilities.mock.calls[0];
    expect(query.lat).toBeCloseTo(10.7769);
    expect(query.lng).toBeCloseTo(106.7009);
    expect(query.radius_km).toBe(5); // mặc định 5 km
  });

  it("nút đổi thành 'Tắt Gần tôi' sau khi bật", async () => {
    mockGeoSuccess();
    renderPage();
    await waitFor(() => screen.getByText("Sân A"));

    await userEvent.click(screen.getByRole("button", { name: /gần tôi/i }));
    await waitFor(() =>
      expect(screen.getByRole("button", { name: /tắt gần tôi/i })).toBeInTheDocument()
    );
  });

  it("hiển thị 3 chip bán kính sau khi bật", async () => {
    mockGeoSuccess();
    renderPage();
    await waitFor(() => screen.getByText("Sân A"));

    await userEvent.click(screen.getByRole("button", { name: /gần tôi/i }));
    await waitFor(() => expect(screen.getByRole("button", { name: "5 km" })).toBeInTheDocument());

    expect(screen.getByRole("button", { name: "3 km" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "10 km" })).toBeInTheDocument();
  });

  it("chip 5 km được đánh dấu active theo mặc định", async () => {
    mockGeoSuccess();
    renderPage();
    await waitFor(() => screen.getByText("Sân A"));

    await userEvent.click(screen.getByRole("button", { name: /gần tôi/i }));
    await waitFor(() => screen.getByRole("button", { name: "5 km" }));

    expect(screen.getByRole("button", { name: "5 km" }))
      .toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: "3 km" }))
      .toHaveAttribute("aria-pressed", "false");
  });
});

// ─────────────────────────────────────────────────────────────────
//  3. Đổi bán kính
// ─────────────────────────────────────────────────────────────────
describe("Đổi bán kính", () => {
  it("gọi lại listFacilities với radius_km mới khi nhấn chip", async () => {
    mockGeoSuccess(10.7769, 106.7009);
    renderPage();
    await waitFor(() => screen.getByText("Sân A"));

    await userEvent.click(screen.getByRole("button", { name: /gần tôi/i }));
    await waitFor(() => screen.getByRole("button", { name: "3 km" }));

    listFacilities.mockClear();
    await userEvent.click(screen.getByRole("button", { name: "3 km" }));

    await waitFor(() => expect(listFacilities).toHaveBeenCalledTimes(1));
    const [query] = listFacilities.mock.calls[0];
    expect(query.radius_km).toBe(3);
    expect(query.lat).toBeCloseTo(10.7769);
  });

  it("chip được nhấn chuyển sang active", async () => {
    mockGeoSuccess();
    renderPage();
    await waitFor(() => screen.getByText("Sân A"));

    await userEvent.click(screen.getByRole("button", { name: /gần tôi/i }));
    await waitFor(() => screen.getByRole("button", { name: "10 km" }));

    await userEvent.click(screen.getByRole("button", { name: "10 km" }));

    await waitFor(() =>
      expect(screen.getByRole("button", { name: "10 km" }))
        .toHaveAttribute("aria-pressed", "true")
    );
    expect(screen.getByRole("button", { name: "5 km" }))
      .toHaveAttribute("aria-pressed", "false");
  });
});

// ─────────────────────────────────────────────────────────────────
//  4. Tắt chế độ Gần tôi
// ─────────────────────────────────────────────────────────────────
describe("Tắt Gần tôi", () => {
  it("gọi lại listFacilities không có lat/lng/radius_km", async () => {
    mockGeoSuccess();
    renderPage();
    await waitFor(() => screen.getByText("Sân A"));

    await userEvent.click(screen.getByRole("button", { name: /gần tôi/i }));
    await waitFor(() => screen.getByRole("button", { name: /tắt gần tôi/i }));

    listFacilities.mockClear();
    await userEvent.click(screen.getByRole("button", { name: /tắt gần tôi/i }));

    await waitFor(() => expect(listFacilities).toHaveBeenCalledTimes(1));
    const [query] = listFacilities.mock.calls[0];
    expect(query).not.toHaveProperty("lat");
    expect(query).not.toHaveProperty("lng");
    expect(query).not.toHaveProperty("radius_km");
  });

  it("nút trở lại text 'Gần tôi'", async () => {
    mockGeoSuccess();
    renderPage();
    await waitFor(() => screen.getByText("Sân A"));

    await userEvent.click(screen.getByRole("button", { name: /gần tôi/i }));
    await waitFor(() => screen.getByRole("button", { name: /tắt gần tôi/i }));
    await userEvent.click(screen.getByRole("button", { name: /tắt gần tôi/i }));

    await waitFor(() =>
      expect(screen.getByRole("button", { name: /^gần tôi$/i })).toBeInTheDocument()
    );
  });

  it("chip bán kính ẩn sau khi tắt", async () => {
    mockGeoSuccess();
    renderPage();
    await waitFor(() => screen.getByText("Sân A"));

    await userEvent.click(screen.getByRole("button", { name: /gần tôi/i }));
    await waitFor(() => screen.getByRole("button", { name: "5 km" }));
    await userEvent.click(screen.getByRole("button", { name: /tắt gần tôi/i }));

    await waitFor(() =>
      expect(screen.queryByRole("button", { name: "5 km" })).not.toBeInTheDocument()
    );
  });
});

// ─────────────────────────────────────────────────────────────────
//  5. Lỗi định vị
// ─────────────────────────────────────────────────────────────────
describe("Lỗi định vị", () => {
  it("hiển thị thông báo khi từ chối quyền (code 1)", async () => {
    mockGeoError(1);
    renderPage();
    await waitFor(() => screen.getByText("Sân A"));

    await userEvent.click(screen.getByRole("button", { name: /gần tôi/i }));

    await waitFor(() =>
      expect(screen.getByRole("alert")).toHaveTextContent(/từ chối cấp quyền định vị/i)
    );
  });

  it("hiển thị thông báo khi không xác định được vị trí (code 2)", async () => {
    mockGeoError(2);
    renderPage();
    await waitFor(() => screen.getByText("Sân A"));

    await userEvent.click(screen.getByRole("button", { name: /gần tôi/i }));

    await waitFor(() =>
      expect(screen.getByRole("alert")).toHaveTextContent(/không xác định được vị trí/i)
    );
  });

  it("hiển thị thông báo timeout (code 3)", async () => {
    mockGeoError(3);
    renderPage();
    await waitFor(() => screen.getByText("Sân A"));

    await userEvent.click(screen.getByRole("button", { name: /gần tôi/i }));

    await waitFor(() =>
      expect(screen.getByRole("alert")).toHaveTextContent(/hết thời gian/i)
    );
  });

  it("danh sách giữ nguyên khi từ chối quyền", async () => {
    mockGeoError(1);
    renderPage();
    await waitFor(() => screen.getByText("Sân A"));

    const callsBefore = listFacilities.mock.calls.length;
    await userEvent.click(screen.getByRole("button", { name: /gần tôi/i }));
    await waitFor(() => screen.getByRole("alert"));

    // Không gọi thêm listFacilities sau khi lỗi
    expect(listFacilities).toHaveBeenCalledTimes(callsBefore);
    // Danh sách vẫn hiển thị
    expect(screen.getByText("Sân A")).toBeInTheDocument();
  });

  it("chế độ nearMe không bật sau khi lỗi (chip bán kính không hiển thị)", async () => {
    mockGeoError(1);
    renderPage();
    await waitFor(() => screen.getByText("Sân A"));

    await userEvent.click(screen.getByRole("button", { name: /gần tôi/i }));
    await waitFor(() => screen.getByRole("alert"));

    expect(screen.queryByRole("button", { name: "5 km" })).not.toBeInTheDocument();
  });

  it("thông báo lỗi tự biến mất sau 4 giây", async () => {
    mockGeoError(1);
    renderPage();
    await waitFor(() => expect(listFacilities).toHaveBeenCalled());

    await userEvent.click(screen.getByRole("button", { name: /gần tôi/i }));
    await waitFor(() => screen.getByRole("alert"));

    // setTimeout 4 s thực trong component — chờ thật
    await waitFor(
      () => expect(screen.queryByRole("alert")).not.toBeInTheDocument(),
      { timeout: 5000 }
    );
  }, 7000);

  it("nút Gần tôi dùng được lại sau khi lỗi (không bị disabled)", async () => {
    mockGeoError(1);
    renderPage();
    await waitFor(() => screen.getByText("Sân A"));

    await userEvent.click(screen.getByRole("button", { name: /gần tôi/i }));
    await waitFor(() => screen.getByRole("alert"));

    expect(screen.getByRole("button", { name: /gần tôi/i })).not.toBeDisabled();
  });
});

// ─────────────────────────────────────────────────────────────────
//  6. Kết hợp bộ lọc văn bản + Gần tôi
// ─────────────────────────────────────────────────────────────────
describe("Kết hợp bộ lọc văn bản + Gần tôi", () => {
  it("giữ lat/lng/radius_km khi submit form tìm kiếm", async () => {
    mockGeoSuccess(10.7769, 106.7009);
    renderPage();
    await waitFor(() => screen.getByText("Sân A"));

    await userEvent.click(screen.getByRole("button", { name: /gần tôi/i }));
    await waitFor(() => screen.getByRole("button", { name: /tắt gần tôi/i }));

    listFacilities.mockClear();
    const input = screen.getByRole("textbox", { name: /tên cơ sở/i });
    await userEvent.type(input, "Sân A");
    await userEvent.click(screen.getByRole("button", { name: /tìm sân/i }));

    await waitFor(() => expect(listFacilities).toHaveBeenCalledTimes(1));
    const [query] = listFacilities.mock.calls[0];
    expect(query.search).toBe("Sân A");
    expect(query.lat).toBeCloseTo(10.7769);
    expect(query.radius_km).toBe(5);
  });
});

// ─────────────────────────────────────────────────────────────────
//  7. Hiển thị distance_km trên card
// ─────────────────────────────────────────────────────────────────
describe("Hiển thị distance_km", () => {
  it("hiển thị khoảng cách trên card khi distance_km có giá trị", async () => {
    renderPage();
    await waitFor(() => screen.getByText("Sân B")); // FAC_B có distance_km = 2.34
    expect(screen.getByText("2,3 km")).toBeInTheDocument();
  });

  it("không hiển thị badge khoảng cách khi distance_km là null", async () => {
    renderPage();
    await waitFor(() => screen.getByText("Sân A")); // FAC_A có distance_km = null
    // Không có "null km" hay "0.00 km" trên màn hình
    expect(screen.queryByText(/null km/i)).not.toBeInTheDocument();
  });
});

// ─────────────────────────────────────────────────────────────────
//  8. Race condition: đổi chip nhanh → chỉ nhận kết quả của chip cuối
// ─────────────────────────────────────────────────────────────────
describe("Race condition khi đổi chip nhanh", () => {
  it("kết quả hiển thị là của chip cuối, không phải chip cũ", async () => {
    mockGeoSuccess(10.7769, 106.7009);

    // Lần 1 (radius=5, bật nearMe): resolve ngay
    // Lần 2 (radius=10): resolve chậm — sẽ bị abort
    // Lần 3 (radius=3): resolve ngay với dữ liệu riêng
    const FAC_10KM = { ...FAC_A, id: 10, name: "Sân 10km" };
    const FAC_3KM  = { ...FAC_B, id: 3,  name: "Sân 3km"  };

    let resolveSlowRequest;
    listFacilities
      .mockResolvedValueOnce(makeResponse([FAC_A, FAC_B]))          // mount ban đầu
      .mockResolvedValueOnce(makeResponse([FAC_A, FAC_B]))          // bật nearMe (radius=5)
      .mockImplementationOnce((_q, signal) =>                       // radius=10 — chậm
        new Promise((resolve, reject) => {
          resolveSlowRequest = () => resolve(makeResponse([FAC_10KM]));
          signal?.addEventListener("abort", () =>
            reject(new axios.CanceledError())
          );
        })
      )
      .mockResolvedValueOnce(makeResponse([FAC_3KM]));              // radius=3 — nhanh

    renderPage();
    await waitFor(() => screen.getByText("Sân A"));

    // Bật nearMe
    await userEvent.click(screen.getByRole("button", { name: /gần tôi/i }));
    await waitFor(() => screen.getByRole("button", { name: "10 km" }));

    // Bấm 10 km (request chậm chưa về)
    await userEvent.click(screen.getByRole("button", { name: "10 km" }));

    // Bấm 3 km ngay — abort request 10 km, gửi request 3 km
    await userEvent.click(screen.getByRole("button", { name: "3 km" }));

    // Request 3 km về trước
    await waitFor(() => screen.getByText("Sân 3km"));

    // Cho request 10 km về sau (đã bị abort — không được áp dụng)
    act(() => { resolveSlowRequest?.(); });

    // Danh sách vẫn là kết quả của 3 km
    await waitFor(() => expect(screen.queryByText("Sân 10km")).not.toBeInTheDocument());
    expect(screen.getByText("Sân 3km")).toBeInTheDocument();
  });
});

// ─────────────────────────────────────────────────────────────────
//  9. Bản đồ không remount khi fetch lại (mapKey ổn định)
// ─────────────────────────────────────────────────────────────────
describe("Bản đồ không remount khi fetch lại", () => {
  it("mapKey cố định khi userPos không đổi, đổi đúng 1 lần khi bật nearMe", async () => {
    const { MapContainer } = await import("react-leaflet");
    MapContainer.mockClear();

    mockGeoSuccess(10.7769, 106.7009);
    listFacilities
      .mockResolvedValueOnce(makeResponse([FAC_A, FAC_B]))  // mount ban đầu
      .mockResolvedValueOnce(makeResponse([FAC_A, FAC_B]))  // bật nearMe
      .mockResolvedValueOnce(makeResponse([FAC_A]));        // tìm lại (userPos không đổi)

    renderPage();
    await waitFor(() => screen.getByText("Sân A"));

    // key sau mount ban đầu: avg (không có userPos)
    const keysBeforeNearMe = MapContainer.mock.calls.map((c) => c[0]?.["data-mapkey"] ?? null);
    expect(keysBeforeNearMe.every((k) => k === null || k?.startsWith("avg:"))).toBe(true);

    MapContainer.mockClear();

    // Bật nearMe → key đổi sang "user:..."
    await userEvent.click(screen.getByRole("button", { name: /gần tôi/i }));
    await waitFor(() => screen.getByRole("button", { name: /tắt gần tôi/i }));

    const keysAfterNearMe = MapContainer.mock.calls.map((c) => c[0]?.["data-mapkey"] ?? null);
    expect(keysAfterNearMe.some((k) => k?.startsWith("user:"))).toBe(true);

    MapContainer.mockClear();

    // Tìm lại (userPos không đổi) → key vẫn là "user:..." như cũ, không có key mới khác
    const callsAfterNearMe = listFacilities.mock.calls.length;
    const input = screen.getByRole("textbox", { name: /tên cơ sở/i });
    await userEvent.type(input, "A");
    await userEvent.click(screen.getByRole("button", { name: /tìm sân/i }));
    await waitFor(() => expect(listFacilities).toHaveBeenCalledTimes(callsAfterNearMe + 1));

    const keysAfterSearch = MapContainer.mock.calls.map((c) => c[0]?.["data-mapkey"] ?? null);
    const uniqueKeys = [...new Set(keysAfterSearch.filter(Boolean))];
    expect(uniqueKeys).toHaveLength(1);
    expect(uniqueKeys[0]).toMatch(/^user:/);
  });
});

// ─────────────────────────────────────────────────────────────────
describe("Ảnh bìa trên thẻ cơ sở", () => {
  it("có ảnh, không ảnh và ảnh lỗi", async () => {
    listFacilities.mockResolvedValue(
      makeResponse([{ ...FAC_A, cover_photo: "https://r2/a.jpg" }, { ...FAC_B, cover_photo: null }])
    );
    renderPage();
    const cardA = (await screen.findByText("Sân A")).closest("a");
    const cardB = screen.getByText("Sân B").closest("a");

    const img = cardA.querySelector("img");
    expect(img).toHaveAttribute("src", "https://r2/a.jpg");
    expect(img).toHaveAttribute("loading", "lazy");
    expect(cardB.querySelector("img")).toBeNull();
    expect(cardB.querySelector(".cover__ph")).toBeInTheDocument();

    fireEvent.error(img);
    expect(cardA.querySelector("img")).toBeNull();
    expect(cardA.querySelector(".cover__ph")).toBeInTheDocument();
  });
});

// ─────────────────────────────────────────────────────────────────
//  10. Stale closure: applied và radiusKm phải là giá trị mới nhất
//      khi callback getCurrentPosition chạy
// ─────────────────────────────────────────────────────────────────
describe("Stale closure – applied và radiusKm trong callback định vị", () => {
  it("dùng applied mới nhất khi người dùng sửa bộ lọc trước khi định vị xong", async () => {
    // getCurrentPosition KHÔNG gọi success ngay — ta kiểm soát thủ công
    let resolveGeo;
    vi.spyOn(navigator.geolocation, "getCurrentPosition").mockImplementation(
      (success) => { resolveGeo = () => success({ coords: { latitude: 10.7769, longitude: 106.7009 } }); }
    );

    renderPage();
    await waitFor(() => screen.getByText("Sân A"));

    // 1. Nhấn "Gần tôi" — geolocation chưa phản hồi
    await userEvent.click(screen.getByRole("button", { name: /gần tôi/i }));
    expect(resolveGeo).toBeDefined(); // đảm bảo mock đã được gọi

    // 2. Trong khi chờ định vị, người dùng gõ vào ô tìm kiếm và nhấn "Tìm sân"
    //    → applied.search thay đổi thành "Sân A"
    const input = screen.getByRole("textbox", { name: /tên cơ sở/i });
    await userEvent.type(input, "Sân A");
    await userEvent.click(screen.getByRole("button", { name: /tìm sân/i }));

    listFacilities.mockClear();

    // 3. Bây giờ định vị mới hoàn thành
    act(() => { resolveGeo(); });

    // 4. fetch phải dùng applied mới (search="Sân A"), không phải applied cũ (search="")
    await waitFor(() => expect(listFacilities).toHaveBeenCalledTimes(1));
    const [query] = listFacilities.mock.calls[0];
    expect(query.search).toBe("Sân A");
    expect(query.lat).toBeCloseTo(10.7769);
    expect(query.radius_km).toBe(5);
  });

  it("dùng radiusKm mới nhất khi người dùng đổi bán kính qua chip trước khi định vị xong", async () => {
    // Ta cần chip hiển thị trước khi geo resolve, nên mô phỏng: bật nearMe thành công một lần,
    // tắt, rồi bật lại với geo chậm — radiusKm đã được đổi sang 10 km bởi chip trong lần đầu.
    let resolveGeo;

    // Lần bật đầu tiên: resolve ngay để chip xuất hiện
    vi.spyOn(navigator.geolocation, "getCurrentPosition")
      .mockImplementationOnce((success) =>
        success({ coords: { latitude: 10.7769, longitude: 106.7009 } })
      )
      // Lần bật thứ hai: delay
      .mockImplementationOnce((success) => {
        resolveGeo = () => success({ coords: { latitude: 10.7769, longitude: 106.7009 } });
      });

    renderPage();
    await waitFor(() => screen.getByText("Sân A"));

    // Bật nearMe lần 1 để chip hiện ra
    await userEvent.click(screen.getByRole("button", { name: /gần tôi/i }));
    await waitFor(() => screen.getByRole("button", { name: "10 km" }));

    // Đổi radius sang 10 km
    await userEvent.click(screen.getByRole("button", { name: "10 km" }));
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "10 km" })).toHaveAttribute("aria-pressed", "true")
    );

    // Tắt nearMe
    await userEvent.click(screen.getByRole("button", { name: /tắt gần tôi/i }));
    await waitFor(() => screen.getByRole("button", { name: /^gần tôi$/i }));

    // Bật lại — geo sẽ chậm
    await userEvent.click(screen.getByRole("button", { name: /gần tôi/i }));
    expect(resolveGeo).toBeDefined();

    listFacilities.mockClear();

    // Geo hoàn thành — phải dùng radiusKm = 10, không phải 5 (mặc định ban đầu)
    act(() => { resolveGeo(); });

    await waitFor(() => expect(listFacilities).toHaveBeenCalledTimes(1));
    const [query] = listFacilities.mock.calls[0];
    expect(query.radius_km).toBe(10);
    expect(query.lat).toBeCloseTo(10.7769);
  });
});
