import nodemailer from "nodemailer";

/**
 * Email delivery. Two transports:
 *  - smtp: real delivery through SMTP_URL (any provider: SES, Postmark, Mailgun, SendGrid, Resend SMTP…)
 *  - log:  development only. Writes the message (including links) to the server log instead of sending.
 *          The server refuses to start with this transport in production.
 */
export function createMailer(config, logger) {
  if (config.email.transport === "smtp") {
    const transport = nodemailer.createTransport(config.email.smtpUrl);
    return {
      name: "smtp",
      async send({ to, subject, text, html }) {
        await transport.sendMail({ from: config.email.from, to, subject, text, html });
      },
    };
  }
  return {
    name: "log",
    async send({ to, subject, text }) {
      logger.info({ email: { to, subject, text } }, `[email:log] ${subject} → ${to}`);
    },
  };
}

/** In-memory mailer for tests: messages are collected in `outbox`. */
export function createMemoryMailer() {
  const outbox = [];
  return {
    name: "memory",
    outbox,
    async send(message) {
      outbox.push(message);
    },
    /** Last message sent to an address. */
    lastTo(address) {
      return outbox.findLast((m) => m.to === address);
    },
  };
}

/**
 * Sends without blocking the request and without letting delivery failures change the response
 * (important for forgot-password, where response timing must not reveal whether an account exists).
 */
export function sendInBackground(mailer, message, logger) {
  Promise.resolve()
    .then(() => mailer.send(message))
    .catch((err) => logger?.error({ err: err.message, subject: message.subject }, "Email delivery failed"));
}
