import { createApp } from "./app.js";
import { env } from "./config/env.js";
import { closeDatabase } from "./infrastructure/database/db.js";
import { loadSigningKeys } from "./infrastructure/cryptography/signing-keys.js";
import { logger } from "./infrastructure/logging/logger.js";
import { getMailer } from "./infrastructure/mail/mailer.js";

const app = createApp();

await loadSigningKeys();
getMailer();

const server = app.listen(env.PORT, (err) => {
  if (err) {
    logger.error({ err }, "Failed to start server");
    void closeDatabase().finally(() => process.exit(1));
    return;
  }
  const address = server.address();
  if (address && typeof address === "object") {
    logger.info({ port: address.port }, `Autharis listening on port ${address.port}`);
  } else {
    logger.info("Autharis listening");
  }
});

let shuttingDown = false;

function shutdown(signal: string) {
  if (shuttingDown) return;
  shuttingDown = true;
  logger.info({ signal }, `${signal} received, shutting down`);

  const force = setTimeout(() => process.exit(1), 10_000);
  force.unref();

  server.close(async () => {
    await closeDatabase();
    process.exit(0);
  });
  server.closeIdleConnections();
}

process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("SIGINT", () => shutdown("SIGINT"));
