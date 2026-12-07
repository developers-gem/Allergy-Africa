import { z } from "zod";
import { ApiError } from "../lib/ApiError.js";

/**
 * Validates req.body / req.query / req.params against zod schemas.
 * Express 5 makes req.query read-only, so parsed values are exposed on req.valid.
 */
export function validate(schemas) {
  const compiled = Object.fromEntries(
    Object.entries(schemas).map(([part, shape]) => [part, shape instanceof z.ZodType ? shape : z.object(shape).strict()]),
  );
  return (req, _res, next) => {
    const valid = {};
    const details = [];
    for (const [part, schema] of Object.entries(compiled)) {
      const result = schema.safeParse(req[part] ?? {});
      if (result.success) valid[part] = result.data;
      else
        for (const issue of result.error.issues)
          details.push({ location: part, path: issue.path.join("."), message: issue.message });
    }
    if (details.length) return next(ApiError.validation(details));
    req.valid = valid;
    next();
  };
}

export const objectId = z.string().regex(/^[a-f0-9]{24}$/i, "Must be a valid id");
