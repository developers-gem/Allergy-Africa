import { describe, expect, it } from "vitest";
import { buildOpenApiSpec } from "../src/docs/openapi.js";
import { buildApp, useTestDatabase } from "./helpers.js";

useTestDatabase({ seed: false });

/** Lists "METHOD /path" for every route registered under /api/v1 (Express 5 router internals). */
function registeredRoutes(app) {
  const walk = (stack, prefix) =>
    stack.flatMap((layer) => {
      if (layer.route) return Object.keys(layer.route.methods).map((m) => [m, `${prefix}${layer.route.path}`]);
      if (layer.name === "router") return walk(layer.handle.stack, prefix + (layer.rawPath ?? ""));
      return [];
    });
  return walk(app.router.stack, "")
    .filter(([, path]) => path.startsWith("/api/v1") && !path.includes("/docs"))
    .map(([method, path]) => {
      const clean = path.replace("/api/v1", "").replace(/\/+/g, "/").replace(/(.)\/$/, "$1").replace(/:(\w+)/g, "{$1}");
      return `${method.toUpperCase()} ${clean}`;
    });
}

describe("OpenAPI documentation", () => {
  it("documents every registered route, and documents nothing that does not exist", () => {
    const routes = registeredRoutes(buildApp()).sort();
    const documented = Object.entries(buildOpenApiSpec().paths)
      .flatMap(([path, ops]) => Object.keys(ops).map((m) => `${m.toUpperCase()} ${path}`))
      .sort();
    expect(routes.length).toBeGreaterThan(25);
    expect(documented).toEqual(routes);
  });
});
