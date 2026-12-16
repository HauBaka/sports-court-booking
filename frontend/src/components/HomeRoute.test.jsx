import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import HomeRoute from "./HomeRoute";

// Mock toàn bộ HomePage để test không phụ thuộc vào useRole/Navigate
vi.mock("../pages/HomePage", () => ({
  default: () => <p>TRANG_CHU</p>,
}));

function setup() {
  render(
    <MemoryRouter initialEntries={["/"]}>
      <Routes>
        <Route path="/" element={<HomeRoute />} />
      </Routes>
    </MemoryRouter>
  );
}

describe("HomeRoute", () => {
  let replaceMock;

  beforeEach(() => {
    // jsdom đánh dấu window.location là non-configurable nên spyOn không dùng được.
    // Cách chuẩn: delete rồi redefine với Object.defineProperty.
    replaceMock = vi.fn();
    Object.defineProperty(window, "location", {
      configurable: true,
      writable: true,
      value: { ...window.location, replace: replaceMock },
    });
  });

  afterEach(() => {
    cleanup();
    localStorage.clear();
    vi.restoreAllMocks();
  });

  it("khách (không có access_token) được chuyển tới /landing/index.html, không tới /login", () => {
    setup();
    expect(replaceMock).toHaveBeenCalledWith("/landing/index.html");
    expect(screen.queryByText("TRANG_CHU")).toBeNull();
  });

  it("đã đăng nhập thì không bị chuyển tới landing, hiển thị trang chủ", () => {
    localStorage.setItem("access_token", "any-token");
    setup();
    expect(replaceMock).not.toHaveBeenCalled();
    expect(screen.getByText("TRANG_CHU")).toBeTruthy();
  });
});
