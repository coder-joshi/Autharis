import { and, eq, isNull, sql } from "drizzle-orm";
import { db, type DbOrTx } from "../../infrastructure/database/db.js";
import { accessTokens, refreshTokens } from "../../infrastructure/database/schema.js";

/** Revokes every refresh token and access token of one grant family. */
export async function revokeFamily(familyId: string, tx: DbOrTx = db): Promise<void> {
  await tx
    .update(refreshTokens)
    .set({ revokedAt: sql`now()` })
    .where(and(eq(refreshTokens.familyId, familyId), isNull(refreshTokens.revokedAt)));
  await tx
    .update(accessTokens)
    .set({ revokedAt: sql`now()` })
    .where(and(eq(accessTokens.refreshFamilyId, familyId), isNull(accessTokens.revokedAt)));
}

/** Replay of an authorization code (RFC 6749 section 4.1.2). */
export async function revokeTokensForAuthCode(authCodeId: string): Promise<void> {
  await db
    .update(accessTokens)
    .set({ revokedAt: sql`now()` })
    .where(and(eq(accessTokens.authCodeId, authCodeId), isNull(accessTokens.revokedAt)));
  const families = await db
    .selectDistinct({ id: refreshTokens.familyId })
    .from(refreshTokens)
    .where(eq(refreshTokens.authCodeId, authCodeId));
  for (const f of families) await revokeFamily(f.id);
}

export async function revokeAllTokensForUser(userId: string, tx: DbOrTx = db): Promise<void> {
  await tx
    .update(accessTokens)
    .set({ revokedAt: sql`now()` })
    .where(and(eq(accessTokens.userId, userId), isNull(accessTokens.revokedAt)));
  await tx
    .update(refreshTokens)
    .set({ revokedAt: sql`now()` })
    .where(and(eq(refreshTokens.userId, userId), isNull(refreshTokens.revokedAt)));
}

/** When a user withdraws consent from one application. */
export async function revokeTokensForUserAndClient(
  userId: string,
  clientRef: string,
): Promise<void> {
  await db
    .update(accessTokens)
    .set({ revokedAt: sql`now()` })
    .where(
      and(
        eq(accessTokens.userId, userId),
        eq(accessTokens.clientRef, clientRef),
        isNull(accessTokens.revokedAt),
      ),
    );
  await db
    .update(refreshTokens)
    .set({ revokedAt: sql`now()` })
    .where(
      and(
        eq(refreshTokens.userId, userId),
        eq(refreshTokens.clientRef, clientRef),
        isNull(refreshTokens.revokedAt),
      ),
    );
}
