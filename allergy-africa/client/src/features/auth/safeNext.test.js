import { describe, expect, it } from "vitest";
import { safeNext } from "./safeNext.js";

describe("safeNext", () => {
  it("allows only same-site relative paths", () => {
    expect(safeNext("/vendors?x=1")).toBe("/vendors?x=1");
    expect(safeNext("//evil.example")).toBe("/");
    expect(safeNext("/\\evil.example")).toBe("/");
    expect(safeNext("https://evil.example")).toBe("/");
    expect(safeNext(null)).toBe("/");
  });
});
