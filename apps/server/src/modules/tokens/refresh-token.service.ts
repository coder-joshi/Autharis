import { eq, sql, type SQL } from "drizzle-orm";
import { env } from "../../config/env.js";
import { randomToken, sha256Hex } from "../../infrastructure/cryptography/tokens.js";
import { db, type DbOrTx } from "../../infrastructure/database/db.js";
import { refreshTokens, users } from "../../infrastructure/database/schema.js";
import { audit, type AuditContext } from "../../infrastructure/logging/audit.service.js";
import type { ClientWithUris } from "../clients/client.service.js";
import { OAuthError } from "../oauth/oauth.errors.js";
import { issueAccessToken } from "./access-token.service.js";
import { revokeFamily } from "./revocation.service.js";

export async function issueRefreshToken(
  input: {
    clientRef: string;
    userId: string;
    scope: string;
    authTime: Date;
    familyId: string;
    authCodeId?: string;
    absoluteExpiresAt?: Date;
  },
  tx: DbOrTx = db,
): Promise<string> {
  const token = randomToken(32);
  const absolute: SQL | Date =
    input.absoluteExpiresAt ??
    sql`now() + make_interval(secs => ${env.REFRESH_ABSOLUTE_TTL_SECONDS})`;
  await tx.insert(refreshTokens).values({
    tokenHash: sha256Hex(token),
    familyId: input.familyId,
    clientRef: input.clientRef,
    userId: input.userId,
    scope: input.scope,
    authTime: input.authTime,
    authCodeId: input.authCodeId,
    absoluteExpiresAt: absolute,
    expiresAt: sql`least(now() + make_interval(secs => ${env.REFRESH_TOKEN_TTL_SECONDS}), ${absolute})`,
  });
  return token;
}

export async function rotateRefreshToken(
  input: { token: string; client: ClientWithUris; requestedScope?: string },
  ctx: AuditContext,
) {
  const result = await db.transaction(async (tx) => {
    const [found] = await tx
      .select({
        row: refreshTokens,
        user: users,
        alive: sql<boolean>`(${refreshTokens.expiresAt} > now() and ${refreshTokens.absoluteExpiresAt} > now())`,
      })
      .from(refreshTokens)
      .innerJoin(users, eq(users.id, refreshTokens.userId))
      .where(eq(refreshTokens.tokenHash, sha256Hex(input.token)))
      .for("update", { of: refreshTokens })
      .limit(1);

    if (!found) return { kind: "bad" as const };
    const { row, user, alive } = found;
    if (row.clientRef !== input.client.id) return { kind: "bad" as const };
    if (row.usedAt !== null) {
      await revokeFamily(row.familyId, tx); // commits because we return, not throw
      return { kind: "reuse" as const, familyId: row.familyId, userId: row.userId };
    }
    if (row.revokedAt !== null || !alive || user.status !== "active") {
      return { kind: "bad" as const };
    }

    // Scope may be narrowed, never widened (RFC 6749 section 6).
    const original = row.scope.split(" ");
    let granted = original;
    if (input.requestedScope !== undefined) {
      const wanted = input.requestedScope.split(" ").filter(Boolean);
      if (wanted.length === 0 || wanted.some((s) => !original.includes(s))) {
        return { kind: "bad_scope" as const };
      }
      granted = original.filter((s) => wanted.includes(s));
    }

    await tx
      .update(refreshTokens)
      .set({ usedAt: sql`now()` })
      .where(eq(refreshTokens.id, row.id));

    const refreshToken = await issueRefreshToken(
      {
        clientRef: row.clientRef,
        userId: row.userId,
        scope: row.scope, // the next token keeps the full original grant
        authTime: row.authTime,
        familyId: row.familyId,
        absoluteExpiresAt: row.absoluteExpiresAt,
      },
      tx,
    );
    const access = await issueAccessToken(
      {
        clientRef: row.clientRef,
        userId: row.userId,
        scope: granted.join(" "),
        refreshFamilyId: row.familyId,
      },
      tx,
    );
    return {
      kind: "ok" as const,
      user,
      authTime: row.authTime,
      scope: granted.join(" "),
      refreshToken,
      access,
    };
  });

  if (result.kind === "reuse") {
    await audit(
      "refresh_token.reuse_detected",
      { ...ctx, actorUserId: result.userId },
      {
        subjectType: "refresh_family",
        subjectId: result.familyId,
      },
    );
  }
  if (result.kind === "bad_scope") {
    throw new OAuthError("invalid_scope", "scope exceeds the original grant");
  }
  if (result.kind !== "ok") {
    throw new OAuthError("invalid_grant", "the refresh token is invalid, expired or already used");
  }
  return result;
}
