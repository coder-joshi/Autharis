import { and, desc, eq, sql } from "drizzle-orm";
import { db } from "../../infrastructure/database/db.js";
import { oauthClients, userConsents } from "../../infrastructure/database/schema.js";
import { revokeTokensForUserAndClient } from "../tokens/revocation.service.js";

export interface UserConsentSummary {
  clientRef: string;
  clientName: string;
  grantedAt: Date;
}

export const consentService = {
  async get(userId: string, clientRef: string) {
    const [row] = await db
      .select()
      .from(userConsents)
      .where(and(eq(userConsents.userId, userId), eq(userConsents.clientRef, clientRef)))
      .limit(1);
    return row ?? null;
  },
  async getForUserWithClient(
    userId: string,
    clientRef: string,
  ): Promise<UserConsentSummary | null> {
    const [row] = await db
      .select({
        clientRef: userConsents.clientRef,
        clientName: oauthClients.name,
        grantedAt: userConsents.updatedAt,
      })
      .from(userConsents)
      .innerJoin(oauthClients, eq(oauthClients.id, userConsents.clientRef))
      .where(and(eq(userConsents.userId, userId), eq(userConsents.clientRef, clientRef)))
      .limit(1);
    return row ?? null;
  },
  async listForUser(userId: string): Promise<UserConsentSummary[]> {
    return db
      .select({
        clientRef: userConsents.clientRef,
        clientName: oauthClients.name,
        grantedAt: userConsents.updatedAt,
      })
      .from(userConsents)
      .innerJoin(oauthClients, eq(oauthClients.id, userConsents.clientRef))
      .where(eq(userConsents.userId, userId))
      .orderBy(desc(userConsents.updatedAt));
  },
  async grant(userId: string, clientRef: string, scopes: string[]) {
    const existing = await this.get(userId, clientRef);
    const merged = [...new Set([...(existing?.scopes ?? []), ...scopes])];
    await db
      .insert(userConsents)
      .values({ userId, clientRef, scopes: merged })
      .onConflictDoUpdate({
        target: [userConsents.userId, userConsents.clientRef],
        set: { scopes: merged, updatedAt: sql`now()` },
      });
  },
  async revoke(userId: string, clientRef: string): Promise<boolean> {
    const deleted = await db
      .delete(userConsents)
      .where(and(eq(userConsents.userId, userId), eq(userConsents.clientRef, clientRef)))
      .returning({ id: userConsents.id });
    await revokeTokensForUserAndClient(userId, clientRef);
    return deleted.length > 0;
  },
};
