import { describe, expect, it } from "vitest";
import { render } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router";
import { isPrivatePath, useNoIndex, usePageDescription, useRouteMeta } from "./seo.js";

const meta = (sel) => document.head.querySelector(sel)?.getAttribute("content");

function Page({ path, description }) {
  useRouteMeta(path);
  usePageDescription(description);
  return null;
}

function NotFound({ path }) {
  useRouteMeta(path);
  useNoIndex();
  return null;
}

describe("SEO metadata", () => {
  it("marks private and token pages noindex", () => {
    expect(isPrivatePath("/account/allergies")).toBe(true);
    expect(isPrivatePath("/reset-password")).toBe(true);
    expect(isPrivatePath("/admin")).toBe(true);
    expect(isPrivatePath("/dishes/jollof-rice")).toBe(false);
    expect(isPrivatePath("/accounting")).toBe(false);
  });

  it("sets canonical without query string, robots and a page description", () => {
    render(
      <MemoryRouter initialEntries={["/dishes?q=egusi"]}>
        <Routes>
          <Route path="*" element={<Page path="/dishes/" description="Browse African dishes." />} />
        </Routes>
      </MemoryRouter>,
    );
    expect(document.head.querySelector('link[rel="canonical"]').getAttribute("href")).toBe(`${window.location.origin}/dishes`);
    expect(meta('meta[name="robots"]')).toBe("index, follow");
    expect(meta('meta[name="description"]')).toBe("Browse African dishes.");
    expect(document.head.querySelectorAll('meta[name="description"]')).toHaveLength(1);
  });

  it("noindexes private pages and not-found screens", () => {
    const { unmount } = render(<Page path="/account/profile" />);
    expect(meta('meta[name="robots"]')).toBe("noindex, nofollow");
    unmount();
    render(<NotFound path="/dishes/missing" />);
    expect(meta('meta[name="robots"]')).toBe("noindex, nofollow");
  });
});
