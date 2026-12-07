import { ipKeyGenerator, rateLimit as expressRateLimit } from "express-rate-limit";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

const clientIp = (req) => ipKeyGenerator(req.ip ?? "unknown");

/**
 * Rate-limit middleware factory with the API's error envelope.
 * Counters are in-process memory: with several API instances, use a shared store (e.g. Redis).
 */
export function rateLimit(config, { windowMs, limit, code = "RATE_LIMITED", message, keyGenerator = clientIp, skipSuccessfulRequests = false }) {
  return expressRateLimit({
    windowMs,
    limit,
    keyGenerator,
    skipSuccessfulRequests,
    standardHeaders: "draft-7",
    legacyHeaders: false,
    skip: () => !config.rateLimitEnabled,
    handler: (req, res, _next, options) => res.status(options.statusCode).json({ error: { code, message, requestId: req.id } }),
  });
}

/** Keys by the email in the request body, so attacks spread across many IPs are still limited per account. */
const emailKey = (prefix) => (req) => {
  const email = typeof req.body?.email === "string" ? req.body.email.trim().toLowerCase().slice(0, 254) : "";
  return email ? `${prefix}:${email}` : `${prefix}:ip:${clientIp(req)}`;
};

export function createRateLimiters(config) {
  const limit = (opts) => rateLimit(config, opts);
  return {
    global: limit({ windowMs: 15 * MINUTE, limit: 600, message: "Too many requests. Please slow down." }),
    // Brute force: per IP, plus per target account (failed attempts only), on top of the account lockout.
    auth: limit({ windowMs: 15 * MINUTE, limit: 20, message: "Too many sign-in attempts. Please try again in a few minutes." }),
    loginPerAccount: limit({
      windowMs: 15 * MINUTE,
      limit: 10,
      keyGenerator: emailKey("login"),
      skipSuccessfulRequests: true,
      message: "Too many sign-in attempts for this account. Please try again in a few minutes.",
    }),
    register: limit({ windowMs: HOUR, limit: 10, message: "Too many accounts created from this network. Please try again later." }),
    // Emails: limits both per IP and per address so the API can't be used to spam someone's inbox.
    emailIp: limit({ windowMs: HOUR, limit: 10, message: "Too many email requests. Please try again later." }),
    emailPerAddress: limit({ windowMs: HOUR, limit: 3, keyGenerator: emailKey("mail"), message: "Too many email requests for this address. Please try again later." }),
    resendVerification: limit({ windowMs: HOUR, limit: 3, keyGenerator: (req) => `verify:${req.user?._id ?? clientIp(req)}`, message: "Too many verification emails. Please wait before asking again." }),
    tokenRedeem: limit({ windowMs: 15 * MINUTE, limit: 20, message: "Too many attempts. Please try again later." }),
    sensitive: limit({ windowMs: 15 * MINUTE, limit: 10, keyGenerator: (req) => `sensitive:${req.user?._id ?? clientIp(req)}`, message: "Too many attempts. Please try again in a few minutes." }),
    uploads: limit({ windowMs: HOUR, limit: 20, keyGenerator: (req) => `upload:${req.user?._id ?? clientIp(req)}`, message: "Too many uploads. Please try again later." }),
    // Guests are keyed by IP with a lower allowance; signed-in users by account with a higher one.
    ai: limit({
      windowMs: HOUR,
      limit: (req) => (req.user ? config.ai.userPerHour : config.ai.guestPerHour),
      keyGenerator: (req) => (req.user ? `ai:user:${req.user._id}` : `ai:ip:${clientIp(req)}`),
      code: "AI_RATE_LIMITED",
      message: "Too many AI requests right now. Please try again later, or sign in for a higher limit.",
    }),
    writes: limit({ windowMs: HOUR, limit: 120, keyGenerator: (req) => `writes:${req.user?._id ?? clientIp(req)}`, message: "Too many submissions. Please try again later." }),
  };
}
