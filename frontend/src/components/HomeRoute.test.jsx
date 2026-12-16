import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import HomeRoute from "./HomeRoute";

vi.mock("../context/RoleContext", () => ({
  useRole: vi.fn(),
}));

import { useRole } from "../context/RoleContext";

function setup() {
  render(
    <MemoryRouter initialEntries={["/"]}>
      <Routes>
        <Route path="/" element={<HomeRoute />} />
        <Route path="/courts" element={<p>TRANG_COURTS</p>} />
        <Route path="/owner/facilities" element={<p>TRANG_OWNER</p>} />
        <Route path="/admin" element={<p>TRANG_ADMIN</p>} />
      </Routes>
    </MemoryRouter>
  );
}

describe("HomeRoute", () => {
  let replaceMock;

  beforeEach(() => {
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
    useRole.mockReturnValue({ role: null });
    setup();
    expect(replaceMock).toHaveBeenCalledWith("/landing/index.html");
    expect(screen.queryByText("TRANG_COURTS")).toBeNull();
  });

  it.each([
    ["customer", "TRANG_COURTS"],
    ["owner",    "TRANG_OWNER"],
    ["admin",    "TRANG_ADMIN"],
  ])(
    "%s đã đăng nhập: replace không được gọi và đến đúng trang",
    (role, expectedText) => {
      localStorage.setItem("access_token", "any-token");
      useRole.mockReturnValue({ role });
      setup();
      expect(replaceMock).not.toHaveBeenCalled();
      expect(screen.getByText(expectedText)).toBeTruthy();
    }
  );
});
