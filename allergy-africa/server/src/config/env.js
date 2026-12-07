import { z } from "zod";

const bool = z
  .enum(["true", "false", "1", "0"])
  .transform((v) => v === "true" || v === "1");

// An empty value in a .env file means "not set", not 0.
const optionalNumber = z.preprocess((v) => (v === "" ? undefined : v), z.coerce.number().min(0).optional());

const schema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().positive().default(4000),
  MONGODB_URI: z.string().min(1, "MONGODB_URI is required"),
  CORS_ORIGINS: z.string().default("http://localhost:5173"),
  JWT_ACCESS_SECRET: z.string().min(32, "JWT_ACCESS_SECRET must be at least 32 characters"),
  JWT_ACCESS_TTL: z.string().default("15m"),
  REFRESH_TOKEN_TTL_DAYS: z.coerce.number().int().positive().default(30),
  COOKIE_SECURE: bool.optional(),
  // lovable: Lovable AI Gateway (Lovable-API-Key header). openai_compatible: any chat-completions
  // endpoint that takes a Bearer token (OpenRouter, Vercel AI Gateway, OpenAI…).
  AI_PROVIDER: z.enum(["lovable", "openai_compatible"]).default("lovable"),
  AI_GATEWAY_BASE_URL: z.union([z.url(), z.literal("")]).default(""),
  AI_GATEWAY_API_KEY: z.string().default(""),
  AI_MODEL: z.string().default(""),
  AI_TIMEOUT_MS: z.coerce.number().int().min(1000).max(120000).default(45000),
  AI_MAX_OUTPUT_TOKENS: z.coerce.number().int().min(500).max(32000).default(6000),
  // Prices per million tokens, for providers that don't publish a price list (lovable does).
  AI_PRICE_INPUT_PER_MILLION: optionalNumber,
  AI_PRICE_OUTPUT_PER_MILLION: optionalNumber,
  AI_PRICE_CURRENCY: z.string().trim().max(12).default("USD"),
  // Stop calling the AI once this much has been spent in the last 24 hours (0 = no cap).
  AI_DAILY_COST_LIMIT: z.coerce.number().min(0).default(0),
  AI_GUEST_HISTORY_DAYS: z.coerce.number().int().min(1).max(365).default(30),
  AI_USAGE_LOG_DAYS: z.coerce.number().int().min(30).max(1095).default(365),
  AI_RATE_LIMIT_GUEST_PER_HOUR: z.coerce.number().int().positive().default(10),
  AI_RATE_LIMIT_USER_PER_HOUR: z.coerce.number().int().positive().default(40),
  RATE_LIMIT_ENABLED: bool.optional(),
  // Reverse proxies in front of the API (load balancer = 1; a CDN such as Cloudflare in front of it = 2).
  // Rate limits and session records use the client IP these proxies report; a wrong value lets clients spoof it.
  TRUST_PROXY_HOPS: z.coerce.number().int().min(0).max(5).default(1),

  // Public URL of the web client: used to build links in emails.
  APP_URL: z.url().default("http://localhost:5173"),
  REQUIRE_EMAIL_VERIFICATION: bool.default(true),
  EMAIL_TRANSPORT: z.enum(["smtp", "log"]).default("log"),
  SMTP_URL: z.string().default(""),
  EMAIL_FROM: z.string().default("Allergy Africa <no-reply@allergyafrica.local>"),

  STORAGE_DRIVER: z.enum(["local", "cloudinary"]).default("local"),
  // Base URL under which locally stored uploads are served (local driver only).
  MEDIA_BASE_URL: z.string().default("/api/v1/media"),
  // Directory for the local driver (default: server/uploads).
  UPLOAD_DIR: z.string().default(""),
  CLOUDINARY_CLOUD_NAME: z.string().default(""),
  CLOUDINARY_API_KEY: z.string().default(""),
  CLOUDINARY_API_SECRET: z.string().default(""),
  CLOUDINARY_FOLDER: z.string().default("allergy-africa"),
  // Release identifier (e.g. git commit or tag), shown by /health and attached to error reports.
  RELEASE: z.string().trim().max(100).default(""),
  // Optional Sentry DSN for server error reports. Blank = disabled.
  SENTRY_DSN: z.union([z.url(), z.literal("")]).default(""),
  SENTRY_ENVIRONMENT: z.string().trim().max(50).default(""),
  // Optional push notifications through Firebase Cloud Messaging (HTTP v1), from a service account
  // with the "Firebase Cloud Messaging API Admin" role. All three blank = push disabled.
  FCM_PROJECT_ID: z.string().trim().default(""),
  FCM_CLIENT_EMAIL: z.string().trim().default(""),
  // PEM private key; "\n" sequences are accepted for one-line environment values.
  FCM_PRIVATE_KEY: z.string().default(""),
  LOG_LEVEL: z.enum(["fatal", "error", "warn", "info", "debug", "trace", "silent"]).default("info"),
});

/**
 * Validates process.env and returns a frozen config object.
 * Throws with a readable list of problems so the server refuses to start misconfigured.
 */
export function loadConfig(source = process.env) {
  const parsed = schema.safeParse(source);
  if (!parsed.success) {
    const problems = parsed.error.issues.map((i) => `  - ${i.path.join(".")}: ${i.message}`);
    throw new Error(`Invalid environment configuration:\n${problems.join("\n")}`);
  }
  const env = parsed.data;
  const problems = [];
  if (env.EMAIL_TRANSPORT === "smtp" && !env.SMTP_URL) problems.push("SMTP_URL is required when EMAIL_TRANSPORT=smtp");
  if (env.NODE_ENV === "production" && env.EMAIL_TRANSPORT !== "smtp") {
    problems.push("EMAIL_TRANSPORT must be smtp in production (the log transport writes emails to the server log)");
  }
  if (env.STORAGE_DRIVER === "cloudinary" && !(env.CLOUDINARY_CLOUD_NAME && env.CLOUDINARY_API_KEY && env.CLOUDINARY_API_SECRET)) {
    problems.push("CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY and CLOUDINARY_API_SECRET are required when STORAGE_DRIVER=cloudinary");
  }
  const fcmSet = [env.FCM_PROJECT_ID, env.FCM_CLIENT_EMAIL, env.FCM_PRIVATE_KEY].filter(Boolean).length;
  if (fcmSet > 0 && fcmSet < 3) problems.push("FCM_PROJECT_ID, FCM_CLIENT_EMAIL and FCM_PRIVATE_KEY must be set together (or all left blank to disable push)");
  const aiBaseUrl = (env.AI_GATEWAY_BASE_URL || (env.AI_PROVIDER === "lovable" ? "https://ai.gateway.lovable.dev/v1" : "")).replace(/\/+$/, "");
  if (env.AI_PROVIDER === "openai_compatible" && env.AI_GATEWAY_API_KEY && !env.AI_GATEWAY_BASE_URL) {
    problems.push("AI_GATEWAY_BASE_URL is required when AI_PROVIDER=openai_compatible");
  }
  if (env.AI_GATEWAY_API_KEY && !env.AI_MODEL) problems.push("AI_MODEL is required when AI_GATEWAY_API_KEY is set");
  if (env.NODE_ENV === "production" && aiBaseUrl.startsWith("http://")) problems.push("AI_GATEWAY_BASE_URL must use HTTPS in production");
  if (env.NODE_ENV === "production") {
    // Refuse insecure overrides rather than run a production server that silently weakens security.
    if (env.COOKIE_SECURE === false) problems.push("COOKIE_SECURE cannot be false in production (refresh cookies would travel over plain HTTP)");
    if (env.RATE_LIMIT_ENABLED === false) problems.push("RATE_LIMIT_ENABLED cannot be false in production");
    if (!env.APP_URL.startsWith("https://")) problems.push("APP_URL must use HTTPS in production");
    const origins = env.CORS_ORIGINS.split(",").map((s) => s.trim()).filter(Boolean);
    if (!origins.length || origins.some((o) => !o.startsWith("https://") || o === "*")) {
      problems.push("CORS_ORIGINS must list only HTTPS origins in production (no wildcards, no http://)");
    }
    if (/change|example|secret|password|placeholder/i.test(env.JWT_ACCESS_SECRET) || new Set(env.JWT_ACCESS_SECRET).size < 16) {
      problems.push("JWT_ACCESS_SECRET looks like a placeholder: generate a random value (e.g. openssl rand -base64 48)");
    }
    if (env.STORAGE_DRIVER === "local" && !env.UPLOAD_DIR) problems.push("UPLOAD_DIR is required with STORAGE_DRIVER=local in production (a persistent disk)");
  }
  if (problems.length) throw new Error(`Invalid environment configuration:\n${problems.map((p) => `  - ${p}`).join("\n")}`);
  return Object.freeze({
    ...env,
    isProduction: env.NODE_ENV === "production",
    isTest: env.NODE_ENV === "test",
    corsOrigins: env.CORS_ORIGINS.split(",").map((s) => s.trim()).filter(Boolean),
    cookieSecure: env.COOKIE_SECURE ?? env.NODE_ENV === "production",
    rateLimitEnabled: env.RATE_LIMIT_ENABLED ?? env.NODE_ENV !== "test",
    appUrl: env.APP_URL.replace(/\/+$/, ""),
    push: Object.freeze({
      enabled: Boolean(env.FCM_PROJECT_ID && env.FCM_CLIENT_EMAIL && env.FCM_PRIVATE_KEY),
      projectId: env.FCM_PROJECT_ID,
      clientEmail: env.FCM_CLIENT_EMAIL,
      privateKey: env.FCM_PRIVATE_KEY.replace(/\\n/g, "\n"),
    }),
    email: Object.freeze({ transport: env.EMAIL_TRANSPORT, smtpUrl: env.SMTP_URL, from: env.EMAIL_FROM }),
    storage: Object.freeze({
      driver: env.STORAGE_DRIVER,
      mediaBaseUrl: env.MEDIA_BASE_URL.replace(/\/+$/, ""),
      localDir: env.UPLOAD_DIR || null,
      cloudinary: { cloudName: env.CLOUDINARY_CLOUD_NAME, apiKey: env.CLOUDINARY_API_KEY, apiSecret: env.CLOUDINARY_API_SECRET, folder: env.CLOUDINARY_FOLDER },
    }),
    ai: Object.freeze({
      provider: env.AI_PROVIDER,
      baseUrl: aiBaseUrl,
      apiKey: env.AI_GATEWAY_API_KEY,
      model: env.AI_MODEL,
      timeoutMs: env.AI_TIMEOUT_MS,
      maxOutputTokens: env.AI_MAX_OUTPUT_TOKENS,
      price:
        env.AI_PRICE_INPUT_PER_MILLION !== undefined && env.AI_PRICE_OUTPUT_PER_MILLION !== undefined
          ? Object.freeze({ inputPerMillion: env.AI_PRICE_INPUT_PER_MILLION, outputPerMillion: env.AI_PRICE_OUTPUT_PER_MILLION, currency: env.AI_PRICE_CURRENCY })
          : null,
      dailyCostLimit: env.AI_DAILY_COST_LIMIT,
      guestHistoryDays: env.AI_GUEST_HISTORY_DAYS,
      usageLogDays: env.AI_USAGE_LOG_DAYS,
      guestPerHour: env.AI_RATE_LIMIT_GUEST_PER_HOUR,
      userPerHour: env.AI_RATE_LIMIT_USER_PER_HOUR,
      configured: Boolean(aiBaseUrl && env.AI_GATEWAY_API_KEY && env.AI_MODEL),
    }),
  });
}
