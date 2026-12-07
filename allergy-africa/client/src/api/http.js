import axios from "axios";

/** Error thrown by every API call: a stable shape for UI code regardless of failure type. */
export class ApiRequestError extends Error {
  constructor({ status = 0, code = "NETWORK_ERROR", message, details = [], requestId, retryAfter } = {}) {
    super(message ?? "Could not reach the server. Check your connection and try again.");
    this.name = "ApiRequestError";
    this.status = status;
    this.code = code;
    this.details = details;
    this.requestId = requestId;
    this.retryAfter = retryAfter; // seconds, from Retry-After on 429/503
  }

  /** Field → message map for form validation errors. */
  fieldErrors() {
    return Object.fromEntries(this.details.filter((d) => d.path).map((d) => [d.path.split(".")[0], d.message]));
  }
}

export const API_BASE_URL = import.meta.env.VITE_API_URL || "/api/v1";

// The access token lives only in memory (never localStorage); the refresh token is an httpOnly cookie.
let accessToken = null;
let onSessionExpired = () => {};

export const tokenStore = {
  get: () => accessToken,
  set: (token) => {
    accessToken = token;
  },
  clear: () => {
    accessToken = null;
  },
  onExpired: (fn) => {
    onSessionExpired = fn;
  },
};

export const http = axios.create({
  baseURL: API_BASE_URL,
  withCredentials: true,
  timeout: 45_000,
  headers: { "X-Requested-With": "XMLHttpRequest" },
});

http.interceptors.request.use((config) => {
  if (accessToken && !config.headers.Authorization) config.headers.Authorization = `Bearer ${accessToken}`;
  return config;
});

let refreshing = null;
/** Single-flight refresh: concurrent 401s share one refresh request. */
export function refreshSession() {
  refreshing ??= axios
    .post(`${API_BASE_URL}/auth/refresh`, null, { withCredentials: true, headers: { "X-Requested-With": "XMLHttpRequest" } })
    .then((res) => {
      tokenStore.set(res.data.data.accessToken);
      return res.data.data;
    })
    .finally(() => {
      refreshing = null;
    });
  return refreshing;
}

function toApiError(error) {
  if (error instanceof ApiRequestError) return error;
  const res = error.response;
  if (!res) {
    if (axios.isCancel(error)) return new ApiRequestError({ code: "CANCELLED", message: "Cancelled." });
    if (error.code === "ECONNABORTED") return new ApiRequestError({ code: "TIMEOUT", message: "The request took too long. Please try again." });
    return new ApiRequestError();
  }
  // Text responses (CSV downloads) carry JSON error bodies as a string.
  let data = res.data;
  if (typeof data === "string") {
    try {
      data = JSON.parse(data);
    } catch {
      data = null;
    }
  }
  const body = data?.error;
  return new ApiRequestError({
    status: res.status,
    code: body?.code ?? `HTTP_${res.status}`,
    message: body?.message ?? "Something went wrong. Please try again.",
    details: body?.details ?? [],
    requestId: body?.requestId ?? res.headers?.["x-request-id"],
    retryAfter: Number(res.headers?.["retry-after"]) || undefined,
  });
}

http.interceptors.response.use(
  (res) => res,
  async (error) => {
    const original = error.config;
    const isAuthCall = original?.url?.startsWith("/auth/");
    if (error.response?.status === 401 && accessToken && original && !original._retried && !isAuthCall) {
      original._retried = true;
      try {
        const session = await refreshSession();
        original.headers.Authorization = `Bearer ${session.accessToken}`;
        return http(original);
      } catch {
        tokenStore.clear();
        onSessionExpired();
      }
    }
    throw toApiError(error);
  },
);

/** Unwraps `{ data, meta }` envelopes. */
export const unwrap = (res) => res.data.data;
export const unwrapPage = (res) => ({ items: res.data.data, meta: res.data.meta });
