import mongoose from "mongoose";
import { ApiError } from "../lib/ApiError.js";
import { captureError } from "../lib/monitoring.js";

export function notFound(req, _res, next) {
  next(new ApiError(404, "ROUTE_NOT_FOUND", `No route for ${req.method} ${req.originalUrl}`));
}

function normalize(err) {
  if (err instanceof ApiError) return err;
  if (err instanceof mongoose.Error.ValidationError) {
    const details = Object.values(err.errors).map((e) => ({ location: "body", path: e.path, message: e.message }));
    return ApiError.validation(details);
  }
  if (err instanceof mongoose.Error.CastError) return ApiError.badRequest(`Invalid value for ${err.path}`);
  if (err?.code === 11000) return ApiError.conflict("A record with these details already exists", "DUPLICATE");
  if (err?.type === "entity.parse.failed") return ApiError.badRequest("Malformed JSON body");
  if (err?.type === "entity.too.large") return new ApiError(413, "PAYLOAD_TOO_LARGE", "Request body is too large");
  // Client errors raised by Express middleware (e.g. express.static for a missing file).
  // Their messages may contain file paths, so they are only passed through when marked safe to expose.
  if (Number.isInteger(err?.status) && err.status >= 400 && err.status < 500) {
    if (err.status === 404) return ApiError.notFound("File");
    return new ApiError(err.status, "BAD_REQUEST", err.expose ? err.message : "Bad request");
  }
  return null;
}

// Express recognises error handlers by their 4-argument signature.
export function errorHandler(err, req, res, _next) {
  const known = normalize(err);
  const status = known?.status ?? 500;
  if (status >= 500) {
    req.log?.error({ err }, "Unhandled error");
    // req.route is the matched pattern (e.g. /dishes/:slug), never the concrete URL.
    captureError(err, { requestId: req.id, method: req.method, route: req.route?.path ?? "unmatched" });
  }
  else req.log?.debug({ err: { code: known.code, message: known.message } }, "Request failed");

  const body = {
    error: {
      code: known?.code ?? "INTERNAL_ERROR",
      message: known?.message ?? "Something went wrong on our side. Please try again.",
      requestId: req.id,
    },
  };
  if (known?.details) body.error.details = known.details;
  if (known?.retryAfter) res.setHeader("Retry-After", String(known.retryAfter));
  res.status(status).json(body);
}
