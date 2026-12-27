import { and, eq, gt, isNull, sql } from "drizzle-orm";
import { env } from "../../config/env.js";
import { randomToken, sha256Hex } from "../../infrastructure/cryptography/tokens.js";
import { db, type DbOrTx } from "../../infrastructure/database/db.js";
import { accessTokens, oauthClients, users } from "../../infrastructure/database/schema.js";

export async function issueAccessToken(
  input: {
    clientRef: string;
    userId: string;
    scope: string;
    authCodeId?: string;
    refreshFamilyId?: string;
  },
  tx: DbOrTx = db,
): Promise<{ token: string; expiresIn: number }> {
  const token = randomToken(32);
  await tx.insert(accessTokens).values({
    tokenHash: sha256Hex(token),
    clientRef: input.clientRef,
    userId: input.userId,
    scope: input.scope,
    authCodeId: input.authCodeId,
    refreshFamilyId: input.refreshFamilyId,
    expiresAt: sql`now() + make_interval(secs => ${env.ACCESS_TOKEN_TTL_SECONDS})`,
  });
  return { token, expiresIn: env.ACCESS_TOKEN_TTL_SECONDS };
}

export async function lookupAccessToken(token: string) {
  const [row] = await db
    .select({ token: accessTokens, user: users, client: oauthClients })
    .from(accessTokens)
    .innerJoin(users, eq(users.id, accessTokens.userId))
    .innerJoin(oauthClients, eq(oauthClients.id, accessTokens.clientRef))
    .where(
      and(
        eq(accessTokens.tokenHash, sha256Hex(token)),
        isNull(accessTokens.revokedAt),
        gt(accessTokens.expiresAt, sql`now()`),
        eq(users.status, "active"),
        eq(oauthClients.status, "active"),
      ),
    )
    .limit(1);
  return row ?? null;
}
