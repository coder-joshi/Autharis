import { logger } from "../logging/logger.js";
import { closeDatabase } from "./db.js";
import { runMigrations } from "./migrate.js";

try {
  await runMigrations();
  logger.info("Migrations applied");
} finally {
  await closeDatabase();
}
