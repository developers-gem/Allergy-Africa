import request from "supertest";
import { describe, expect, it } from "vitest";
import { scrubEvent } from "../src/lib/monitoring.js";
import { Dish } from "../src/modules/dishes/dish.model.js";
import { Question } from "../src/modules/community/community.model.js";
import { Vendor } from "../src/modules/vendors/vendor.model.js";
import { buildApp, testConfig, useTestDatabase } from "./helpers.js";

useTestDatabase({ seed: true });

describe("deployment endpoints", () => {
  it("health reports the version and release without touching the database", async () => {
    const app = buildApp({ config: testConfig({ RELEASE: "abc1234" }) });
    const res = await request(app).get("/api/v1/health").expect(200);
    expect(res.body.data).toMatchObject({ status: "ok", release: "abc1234" });
    expect(res.body.data.version).toMatch(/^\d+\.\d+\.\d+/);
    expect(res.headers["cache-control"]).toBe("no-store");
  });

  it("readiness pings the database", async () => {
    const res = await request(buildApp()).get("/api/v1/ready").expect(200);
    expect(res.body.data).toMatchObject({ status: "ready", database: true });
  });

  it("sitemap lists published public pages on APP_URL only", async () => {
    const app = buildApp({ config: testConfig({ APP_URL: "https://allergyafrica.example/" }) });
    const draft = await Dish.findOneAndUpdate({ status: "published" }, { status: "draft" }, { new: true }).lean();
    const published = await Dish.findOne({ status: "published" }).lean();
    const res = await request(app).get("/api/v1/sitemap.xml").expect(200);
    expect(res.headers["content-type"]).toMatch(/application\/xml/);
    expect(res.headers["cache-control"]).toMatch(/public, max-age=3600/);
    const xml = res.text;
    expect(xml).toMatch(/^<\?xml version="1.0" encoding="UTF-8"\?>/);
    expect(xml).toContain("<loc>https://allergyafrica.example/</loc>");
    expect(xml).toContain("<loc>https://allergyafrica.example/privacy</loc>");
    expect(xml).toContain(`<loc>https://allergyafrica.example/dishes/${published.slug}</loc>`);
    expect(xml).not.toContain(`/dishes/${draft.slug}<`);
    expect(xml).not.toMatch(/\/admin|\/account|\/vendor-dashboard/);
    const locs = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
    expect(locs.every((u) => u.startsWith("https://allergyafrica.example/"))).toBe(true);
    expect(new Set(locs).size).toBe(locs.length);
  });

  it("sitemap leaves out unpublished community questions and unapproved vendors", async () => {
    const owner = (await Dish.findOne().lean())._id; // any ObjectId
    const [visible, held] = await Question.create([
      { title: "Visible question about egusi soup", body: "Does egusi soup usually contain crayfish?", author: owner, status: "published", language: "en" },
      { title: "Pending question about groundnut soup", body: "Is there peanut in groundnut soup always?", author: owner, status: "pending", language: "en" },
    ]);
    const pending = await Vendor.findOne({ "listing.status": { $ne: "approved" } }).lean();
    const xml = (await request(buildApp()).get("/api/v1/sitemap.xml").expect(200)).text;
    expect(xml).toContain(`/community/questions/${visible._id}</loc>`);
    expect(xml).not.toContain(String(held._id));
    if (pending) expect(xml).not.toContain(`/vendors/${pending.slug}<`);
  });
});

describe("error-report scrubbing", () => {
  it("keeps the error but drops bodies, cookies, auth headers, query strings and the user", () => {
    const event = scrubEvent({
      exception: { values: [{ type: "Error", value: "boom" }] },
      request: {
        method: "POST",
        url: "https://api.example/api/v1/ai/check?x=1",
        data: '{"text":"egusi soup, I am allergic to shellfish"}',
        cookies: { aa_refresh: "secret" },
        headers: { authorization: "Bearer secret", cookie: "aa_refresh=secret", "user-agent": "UA", "x-request-id": "req-1" },
        query_string: "x=1",
      },
      user: { ip_address: "1.2.3.4", email: "a@b.c" },
      server_name: "host-1",
      breadcrumbs: [{ category: "http", data: { url: "https://smtp.example?user=x" }, message: "POST", timestamp: 1 }],
    });
    expect(event.exception.values[0].value).toBe("boom");
    expect(event.request).toEqual({ method: "POST", url: "https://api.example/api/v1/ai/check", headers: { "user-agent": "UA", "x-request-id": "req-1" } });
    expect(event.user).toBeUndefined();
    expect(event.server_name).toBeUndefined();
    expect(event.breadcrumbs).toEqual([{ timestamp: 1, category: "http", level: undefined, type: undefined }]);
    expect(JSON.stringify(event)).not.toMatch(/secret|shellfish|1\.2\.3\.4/);
  });
});
