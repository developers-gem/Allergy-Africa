/**
 * Writes the OpenAPI 3 description of the API to docs/api/openapi.json (or the given path), for API
 * clients, gateways and reviewers. The running server serves the same document at
 * /api/v1/docs/openapi.json and an interactive explorer at /api/v1/docs.
 *
 *   npm run openapi:export -w server [-- output-file]
 */
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { buildOpenApiSpec } from "../src/docs/openapi.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const out = path.resolve(process.argv[2] ?? path.join(root, "docs/api/openapi.json"));
mkdirSync(path.dirname(out), { recursive: true });
const spec = buildOpenApiSpec();
writeFileSync(out, `${JSON.stringify(spec, null, 2)}\n`);
const ops = Object.values(spec.paths).reduce((n, p) => n + Object.keys(p).filter((k) => ["get", "post", "put", "patch", "delete"].includes(k)).length, 0);
console.log(`Wrote ${path.relative(process.cwd(), out)}: ${Object.keys(spec.paths).length} paths, ${ops} operations.`);
