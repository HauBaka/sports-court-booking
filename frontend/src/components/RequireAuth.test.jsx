import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import RequireAuth from "./RequireAuth";

function LoginWithFrom() {
  const loc = useLocation();
  return <p>FROM:{loc.state?.from ?? "none"}</p>;
}
function setup(initialPath = "/") {
  render(
    <MemoryRouter initialEntries={[initialPath]}>
      <Routes>
        <Route element={<RequireAuth />}>
          <Route path="/" element={<p>TRANG_CHU</p>} />
        </Route>
        <Route path="/login" element={<p>TRANG_DANG_NHAP</p>} />
      </Routes>
    </MemoryRouter>
  );
}

describe("RequireAuth", () => {
  afterEach(() => {
    cleanup();
    localStorage.clear();
  });

  it("chua co token thi redirect ve /login", () => {
    setup();
    expect(screen.getByText("TRANG_DANG_NHAP")).toBeTruthy();
    expect(screen.queryByText("TRANG_CHU")).toBeNull();
  });

  it("co token thi hien trang duoc bao ve", () => {
    localStorage.setItem("access_token", "any-token");
    setup();
    expect(screen.getByText("TRANG_CHU")).toBeTruthy();
    expect(screen.queryByText("TRANG_DANG_NHAP")).toBeNull();
  });

  it("xoa token giua chung thi redirect ve /login", () => {
    localStorage.setItem("access_token", "any-token");
    setup();
    expect(screen.getByText("TRANG_CHU")).toBeTruthy();

    // Xoa token (simulate logout o tab khac)
    localStorage.removeItem("access_token");
    cleanup();
    setup();
    expect(screen.getByText("TRANG_DANG_NHAP")).toBeTruthy();
  });

  it("chua co token thi truyen state.from dung URL nguon", () => {
    render(
      <MemoryRouter initialEntries={["/profile"]}>
        <Routes>
          <Route element={<RequireAuth />}>
            <Route path="/profile" element={<p>PROFILE</p>} />
          </Route>
          <Route path="/login" element={<LoginWithFrom />} />
        </Routes>
      </MemoryRouter>
    );
    expect(screen.getByText("FROM:/profile")).toBeTruthy();
  });
});
