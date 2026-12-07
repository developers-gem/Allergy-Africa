import pino from "pino";

export function createLogger(level = "info", destination) {
  return pino(
    {
      level,
      redact: {
        paths: [
          "req.headers.authorization",
          "req.headers.cookie",
          'res.headers["set-cookie"]',
          "*.password",
          "*.currentPassword",
          "*.newPassword",
          "*.accessToken",
          "*.tokenHash",
          "*.passwordHash",
          "*.token",
          "*.refreshToken",
          "*.apiKey",
        ],
        censor: "[redacted]",
      },
    },
    destination,
  );
}
