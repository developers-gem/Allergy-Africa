import { afterEach, describe, expect, it } from "vitest";
import { ApiRequestError, http } from "./http.js";

const original = http.defaults.adapter;
afterEach(() => {
  http.defaults.adapter = original;
});

const reject = (response, code) => (config) => {
  const err = new Error("fail");
  err.config = config;
  err.code = code;
  err.response = response && { ...response, config, headers: response.headers ?? {} };
  err.isAxiosError = true;
  return Promise.reject(err);
};

describe("http error normalization", () => {
  it("maps the server error envelope to ApiRequestError with field errors", async () => {
    http.defaults.adapter = reject({
      status: 422,
      data: { error: { code: "VALIDATION_ERROR", message: "Invalid input", requestId: "r1", details: [{ path: "email", message: "Enter a valid email address" }] } },
    });
    const err = await http.get("/x").catch((e) => e);
    expect(err).toBeInstanceOf(ApiRequestError);
    expect(err).toMatchObject({ status: 422, code: "VALIDATION_ERROR", message: "Invalid input", requestId: "r1" });
    expect(err.fieldErrors()).toEqual({ email: "Enter a valid email address" });
  });

  it("maps network failures and timeouts to friendly messages", async () => {
    http.defaults.adapter = reject(null);
    expect(await http.get("/x").catch((e) => e.code)).toBe("NETWORK_ERROR");
    http.defaults.adapter = reject(null, "ECONNABORTED");
    expect(await http.get("/x").catch((e) => e.code)).toBe("TIMEOUT");
  });

  it("sends the CSRF header and credentials", async () => {
    let seen;
    http.defaults.adapter = (config) => {
      seen = config;
      return Promise.resolve({ data: { data: 1 }, status: 200, headers: {}, config });
    };
    await http.get("/y");
    expect(seen.withCredentials).toBe(true);
    expect(seen.headers["X-Requested-With"]).toBe("XMLHttpRequest");
  });
});
