import { createApp } from "./app.js";
import { env } from "./config/env.js";
import { closeDatabase } from "./infrastructure/database/db.js";
import { loadSigningKeys } from "./infrastructure/cryptography/signing-keys.js";
import { logger } from "./infrastructure/logging/logger.js";

const app = createApp();

await loadSigningKeys();

const server = app.listen(env.PORT, (err) => {
  if (err) {
    logger.error({ err }, "Failed to start server");
    void closeDatabase().finally(() => process.exit(1));
    return;
  }
  logger.info({ port: env.PORT }, `Autharis listening on port ${env.PORT}`);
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
