import { describe, it, expect } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import CoverImage from "./CoverImage";

describe("CoverImage", () => {
  it("có ảnh: hiện skeleton, tải xong thì bỏ", () => {
    render(<CoverImage src="https://r2/a.jpg" alt="Sân A" />);
    const img = screen.getByRole("img", { name: "Sân A" });
    expect(img).toHaveAttribute("loading", "lazy");
    expect(screen.getByTestId("cover-skeleton")).toBeInTheDocument();

    fireEvent.load(img);
    expect(screen.queryByTestId("cover-skeleton")).toBeNull();
  });

  it("không có ảnh: hiện placeholder", () => {
    render(<CoverImage src={null} />);
    expect(screen.getByTestId("cover-placeholder")).toBeInTheDocument();
  });

  it("ảnh lỗi: hiện placeholder, đổi src thì thử tải lại", () => {
    const { rerender } = render(<CoverImage src="https://r2/loi.jpg" alt="Sân A" />);
    fireEvent.error(screen.getByRole("img"));
    expect(screen.getByTestId("cover-placeholder")).toBeInTheDocument();

    rerender(<CoverImage src="https://r2/moi.jpg" alt="Sân A" />);
    expect(screen.getByRole("img")).toHaveAttribute("src", "https://r2/moi.jpg");
  });
});
