import { describe, expect, it } from "vitest";
import { isStaleChunkError, scrubEvent } from "./monitoring.js";

describe("browser error reports", () => {
  it("drop user details, query strings and non-navigation breadcrumbs", () => {
    const event = scrubEvent({
      request: { url: "https://allergyafrica.example/reset-password?token=secret#x", headers: { Cookie: "a" } },
      user: { email: "someone@example.com", ip_address: "1.2.3.4" },
      breadcrumbs: [
        { category: "console", message: "typed: peanuts" },
        { category: "ui.input", message: "textarea" },
        { category: "navigation", data: { from: "/login?next=/x", to: "/verify-email?token=abc" } },
      ],
    });
    expect(event.request).toEqual({ url: "https://allergyafrica.example/reset-password" });
    expect(event.user).toBeUndefined();
    expect(event.breadcrumbs).toEqual([{ timestamp: undefined, category: "navigation", data: { from: "/login", to: "/verify-email" } }]);
  });

  it("recognises a stale lazy chunk after a new release", () => {
    expect(isStaleChunkError(new TypeError("Failed to fetch dynamically imported module: https://x/assets/DishPage-abc.js"))).toBe(true);
    expect(isStaleChunkError(new Error("Cannot read properties of undefined"))).toBe(false);
  });
});
