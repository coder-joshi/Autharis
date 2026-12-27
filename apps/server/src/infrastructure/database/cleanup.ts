import { sql } from "drizzle-orm";
import { logger } from "../logging/logger.js";
import { closeDatabase, db } from "./db.js";

const GRACE = sql`now() - interval '7 days'`;
await db.execute(sql`delete from authorization_codes where expires_at < ${GRACE}`);
await db.execute(sql`delete from access_tokens where expires_at < ${GRACE}`);
await db.execute(sql`delete from refresh_tokens where absolute_expires_at < ${GRACE}`);
await db.execute(sql`delete from sessions where expires_at < ${GRACE}`);
await db.execute(sql`delete from email_tokens where expires_at < ${GRACE}`);
await closeDatabase();
logger.info("Cleanup finished");
