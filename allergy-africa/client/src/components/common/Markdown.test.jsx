import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { describe, expect, it } from "vitest";
import { Markdown } from "./Markdown.jsx";

const md = (source) => render(<MemoryRouter><Markdown source={source} /></MemoryRouter>);

describe("Markdown", () => {
  it("renders headings, lists, emphasis and links", () => {
    md("## Crayfish\n\nAsk **by name** and *politely*.\n\n- One\n- Two\n\n1. First\n\nSee [the hub](/languages) or [docs](https://example.org/a).");
    expect(screen.getByRole("heading", { level: 2, name: "Crayfish" })).toBeInTheDocument();
    expect(screen.getByText("by name").tagName).toBe("STRONG");
    expect(screen.getByText("politely").tagName).toBe("EM");
    expect(screen.getAllByRole("listitem")).toHaveLength(3);
    expect(screen.getByRole("link", { name: "the hub" })).toHaveAttribute("href", "/languages");
    const ext = screen.getByRole("link", { name: "docs" });
    expect(ext).toHaveAttribute("href", "https://example.org/a");
    expect(ext).toHaveAttribute("rel", expect.stringContaining("noopener"));
  });

  it("never renders raw HTML or unsafe links", () => {
    const { container } = md('<img src=x onerror="alert(1)"> <script>alert(2)</script>\n\n[click](javascript:alert(3)) [proto](//evil.example)');
    expect(container.querySelector("img, script")).toBeNull();
    expect(container.textContent).toContain("<script>alert(2)</script>");
    expect(screen.queryByRole("link")).toBeNull();
    expect(container.textContent).toContain("click");
  });
});
