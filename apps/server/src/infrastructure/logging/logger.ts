import pino from "pino";
import { pinoHttp } from "pino-http";
import { env } from "../../config/env.js";

export const logger = pino({
  level: env.NODE_ENV === "test" ? "silent" : "info",
  redact: {
    paths: [
      "req.headers.authorization",
      "req.headers.cookie",
      'res.headers["set-cookie"]',
      "*.password",
      "*.token",
      "*.code",
      "*.code_verifier",
      "*.client_secret",
      "*.access_token",
      "*.refresh_token",
      "*.id_token",
    ],
    censor: "[redacted]",
  },
});

/** Logs method, path without the query string, and status only. Query strings can carry state and codes. */
export const httpLogger = pinoHttp({
  logger,
  serializers: {
    req: (req) => ({ id: req.id, method: req.method, path: String(req.url).split("?")[0] }),
    res: (res) => ({ status: res.statusCode }),
  },
  autoLogging: { ignore: (req) => req.url === "/health" },
});
