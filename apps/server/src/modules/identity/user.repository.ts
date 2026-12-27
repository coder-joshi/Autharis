import { and, count, desc, eq, ilike, isNull, lt, or } from "drizzle-orm";
import { db, type DbOrTx } from "../../infrastructure/database/db.js";
import { users } from "../../infrastructure/database/schema.js";
export type UserRow = typeof users.$inferSelect;
export type NewUser = Pick<
  typeof users.$inferInsert,
  "email" | "emailNormalized" | "displayName" | "passwordHash" | "role" | "emailVerifiedAt"
>;
export const userRepository = {
  async findById(id: string, tx: DbOrTx = db): Promise<UserRow | null> {
    const [row] = await tx.select().from(users).where(eq(users.id, id)).limit(1);
    return row ?? null;
  },
  async findByEmailNormalized(emailNormalized: string, tx: DbOrTx = db): Promise<UserRow | null> {
    const [row] = await tx
      .select()
      .from(users)
      .where(eq(users.emailNormalized, emailNormalized))
      .limit(1);
    return row ?? null;
  },
  async insert(values: NewUser, tx: DbOrTx = db): Promise<UserRow> {
    const [row] = await tx.insert(users).values(values).returning();
    return row!;
  },
  async markEmailVerified(id: string, tx: DbOrTx = db): Promise<void> {
    await tx
      .update(users)
      .set({ emailVerifiedAt: new Date() })
      .where(and(eq(users.id, id), isNull(users.emailVerifiedAt)));
  },
  async setPasswordHash(id: string, passwordHash: string, tx: DbOrTx = db): Promise<void> {
    await tx.update(users).set({ passwordHash }).where(eq(users.id, id));
  },
  async setStatus(id: string, status: "active" | "disabled", tx: DbOrTx = db): Promise<void> {
    await tx.update(users).set({ status }).where(eq(users.id, id));
  },
  async setRole(id: string, role: "user" | "admin", tx: DbOrTx = db): Promise<void> {
    await tx.update(users).set({ role }).where(eq(users.id, id));
  },
  async countActiveAdmins(tx: DbOrTx = db): Promise<number> {
    const [row] = await tx
      .select({ n: count() })
      .from(users)
      .where(and(eq(users.role, "admin"), eq(users.status, "active")));
    return Number(row?.n ?? 0);
  },
  async list(
    opts: { limit: number; before?: Date; q?: string },
    tx: DbOrTx = db,
  ): Promise<UserRow[]> {
    const pattern = opts.q ? `%${opts.q.replace(/[\\%_]/g, "\\$&")}%` : undefined;
    const search = pattern
      ? or(ilike(users.emailNormalized, pattern), ilike(users.displayName, pattern))
      : undefined;
    return tx
      .select()
      .from(users)
      .where(and(opts.before ? lt(users.createdAt, opts.before) : undefined, search))
      .orderBy(desc(users.createdAt), desc(users.id))
      .limit(opts.limit);
  },
};
