import { and, eq, isNull, sql } from "drizzle-orm";
import { Router } from "express";
import { sha256Hex } from "../../infrastructure/cryptography/tokens.js";
import { db } from "../../infrastructure/database/db.js";
import { accessTokens, refreshTokens } from "../../infrastructure/database/schema.js";
import { audit, requestContext } from "../../infrastructure/logging/audit.service.js";
import type { Limiters } from "../../infrastructure/rate-limiting/rate-limit.middleware.js";
import { registeredOriginCors } from "../../middleware/cors-registered-origins.js";
import { authenticateClient, formValue } from "../oauth/client-auth.js";
import { OAuthError, oauthErrorHandler } from "../oauth/oauth.errors.js";
import { revokeFamily } from "./revocation.service.js";

export function createRevokeRouter(limiters: Limiters): Router {
  const r = Router();
  r.use("/revoke", registeredOriginCors);
  r.post("/revoke", limiters.tokenIp, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!req.is("application/x-www-form-urlencoded")) {
      throw new OAuthError(
        "invalid_request",
        "Content-Type must be application/x-www-form-urlencoded",
      );
    }
    const body = (req.body ?? {}) as Record<string, unknown>;
    const client = await authenticateClient(req);
    const token = formValue(body, "token");
    if (!token) throw new OAuthError("invalid_request", "token is required");

    // token_type_hint is only a hint; we always check both kinds.
    const hash = sha256Hex(token);
    const [refresh] = await db
      .select({ familyId: refreshTokens.familyId, userId: refreshTokens.userId })
      .from(refreshTokens)
      .where(and(eq(refreshTokens.tokenHash, hash), eq(refreshTokens.clientRef, client.id)))
      .limit(1);

    if (refresh) {
      await revokeFamily(refresh.familyId); // also kills the access tokens of that grant
      await audit(
        "token.revoked",
        { ...requestContext(req), actorUserId: refresh.userId },
        { subjectType: "client", subjectId: client.clientId },
      );
    } else {
      await db
        .update(accessTokens)
        .set({ revokedAt: sql`now()` })
        .where(
          and(
            eq(accessTokens.tokenHash, hash),
            eq(accessTokens.clientRef, client.id),
            isNull(accessTokens.revokedAt),
          ),
        );
    }
    res.status(200).end();
  });
  r.use(oauthErrorHandler);
  return r;
}
