/** Operational error carrying an HTTP status and a stable machine-readable code. */
export class ApiError extends Error {
  constructor(status, code, message, details) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    if (details !== undefined) this.details = details;
  }

  static badRequest(message = "Bad request", details) {
    return new ApiError(400, "BAD_REQUEST", message, details);
  }
  static validation(details) {
    return new ApiError(400, "VALIDATION_ERROR", "Request validation failed", details);
  }
  static unauthorized(message = "Authentication required") {
    return new ApiError(401, "UNAUTHORIZED", message);
  }
  static forbidden(message = "You do not have permission to do this") {
    return new ApiError(403, "FORBIDDEN", message);
  }
  static notFound(what = "Resource") {
    return new ApiError(404, "NOT_FOUND", `${what} not found`);
  }
  static conflict(message, code = "CONFLICT") {
    return new ApiError(409, code, message);
  }
}
