import cookieParser from "cookie-parser";
import cors from "cors";
import express from "express";
import helmet from "helmet";
import { pinoHttp } from "pino-http";
import { ApiError } from "./lib/ApiError.js";
import { createRateLimiters } from "./middleware/rateLimit.js";
import { errorHandler, notFound } from "./middleware/errors.js";
import { requestId } from "./middleware/requestId.js";
import { sanitizeBody } from "./middleware/sanitize.js";
import { createAiGateway } from "./modules/ai/ai.gateway.js";
import { createMailer } from "./services/email/mailer.js";
import { createPushSender } from "./services/push/fcm.js";
import { setPushSender } from "./modules/notifications/push.service.js";
import { createStorage } from "./services/storage/storage.js";
import { apiV1 } from "./routes.js";

export function createApp({ config, logger, gateway, mailer, storage, push }) {
  const app = express();
  app.locals.config = config;
  app.locals.mailer = mailer ?? createMailer(config, logger);
  app.locals.storage = storage ?? createStorage(config);
  app.disable("x-powered-by");
  app.set("trust proxy", config.TRUST_PROXY_HOPS ?? 1); // number of reverse proxies in front of the API
  app.set("query parser", "simple");

  const aiGateway = gateway ?? createAiGateway(config.ai, { logger });
  setPushSender(push ?? createPushSender(config.push, logger));
  const limiters = createRateLimiters(config);

  app.use(requestId);
  app.use(
    pinoHttp({
      logger,
      genReqId: (req) => req.id,
      autoLogging: { ignore: (req) => req.url.endsWith("/health") },
      quietReqLogger: true,
    }),
  );
  app.use(
    helmet({
      // Swagger UI (served at /api/v1/docs) needs inline styles/scripts from its own bundle.
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          scriptSrc: ["'self'", "'unsafe-inline'"],
          styleSrc: ["'self'", "'unsafe-inline'"],
          imgSrc: ["'self'", "data:", "https://res.cloudinary.com"],
        },
      },
      crossOriginResourcePolicy: { policy: "same-site" },
    }),
  );
  app.use(
    cors({
      origin(origin, cb) {
        if (!origin || config.corsOrigins.includes(origin)) return cb(null, true);
        cb(new ApiError(403, "CORS_ORIGIN_DENIED", "Origin not allowed"));
      },
      credentials: true,
      methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
      allowedHeaders: ["Content-Type", "Authorization", "X-Requested-With", "X-Request-Id"],
      exposedHeaders: ["X-Request-Id", "RateLimit", "RateLimit-Policy", "Retry-After"],
      maxAge: 600,
    }),
  );
  app.use(express.json({ limit: "100kb" }));
  app.use(cookieParser());
  app.use(sanitizeBody);
  app.use("/api", limiters.global);

  app.get("/", (_req, res) => res.json({ data: { name: "Allergy Africa API", docs: "/api/v1/docs" } }));
  app.use("/api/v1", apiV1({ config, logger, limiters, gateway: aiGateway, storage: app.locals.storage }));

  app.use(notFound);
  app.use(errorHandler);
  return app;
}
