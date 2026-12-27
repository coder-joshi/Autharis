import { randomUUID } from "node:crypto";
import { Router } from "express";
import { requestContext } from "../../infrastructure/logging/audit.service.js";
import type { Limiters } from "../../infrastructure/rate-limiting/rate-limit.middleware.js";
import { registeredOriginCors } from "../../middleware/cors-registered-origins.js";
import { userService } from "../identity/user.service.js";
import { issueAccessToken } from "../tokens/access-token.service.js";
import { issueRefreshToken, rotateRefreshToken } from "../tokens/refresh-token.service.js";
import { redeemAuthorizationCode } from "./authorization-code.service.js";
import { authenticateClient, formValue } from "./client-auth.js";
import { OAuthError, oauthErrorHandler } from "./oauth.errors.js";
import { claimsForScopes } from "../oidc/claims.service.js";
import { signIdToken } from "../oidc/id-token.service.js";

export function createTokenRouter(limiters: Limiters): Router {
  const router = Router();
  router.use("/token", registeredOriginCors);

  router.post("/token", limiters.tokenIp, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("Pragma", "no-cache");
    if (!req.is("application/x-www-form-urlencoded")) {
      throw new OAuthError(
        "invalid_request",
        "Content-Type must be application/x-www-form-urlencoded",
      );
    }
    const body = (req.body ?? {}) as Record<string, unknown>;
    const client = await authenticateClient(req);
    const grantType = formValue(body, "grant_type");

    if (grantType === "authorization_code") {
      if (!client.grantTypes.includes("authorization_code")) {
        throw new OAuthError("unauthorized_client", "grant type not allowed for this client");
      }
      const code = formValue(body, "code");
      if (!code) throw new OAuthError("invalid_request", "code is required");
      const row = await redeemAuthorizationCode({
        code,
        client,
        redirectUri: formValue(body, "redirect_uri"),
        codeVerifier: formValue(body, "code_verifier"),
      });
      const user = await userService.findById(row.userId);
      if (!user || user.status !== "active") {
        throw new OAuthError("invalid_grant", "the grant is no longer valid");
      }
      const scopes = row.scope.split(" ");
      const wantsRefresh =
        scopes.includes("offline_access") && client.grantTypes.includes("refresh_token");
      const familyId = wantsRefresh ? randomUUID() : undefined;
      const access = await issueAccessToken({
        clientRef: client.id,
        userId: user.id,
        scope: row.scope,
        authCodeId: row.id,
        refreshFamilyId: familyId,
      });
      const refreshToken = familyId
        ? await issueRefreshToken({
            clientRef: client.id,
            userId: user.id,
            scope: row.scope,
            authTime: row.authTime,
            familyId,
            authCodeId: row.id,
          })
        : undefined;
      const idToken = await signIdToken({
        clientId: client.clientId,
        sub: user.id,
        authTime: row.authTime,
        nonce: row.nonce,
        accessToken: access.token,
        claims: claimsForScopes(user, scopes),
      });
      res.json({
        access_token: access.token,
        token_type: "Bearer",
        expires_in: access.expiresIn,
        scope: row.scope,
        id_token: idToken,
        ...(refreshToken ? { refresh_token: refreshToken } : {}),
      });
      return;
    }
    if (grantType === "refresh_token") {
      if (!client.grantTypes.includes("refresh_token")) {
        throw new OAuthError("unauthorized_client", "grant type not allowed for this client");
      }
      const presented = formValue(body, "refresh_token");
      if (!presented) throw new OAuthError("invalid_request", "refresh_token is required");
      const out = await rotateRefreshToken(
        { token: presented, client, requestedScope: formValue(body, "scope") },
        requestContext(req),
      );
      const idToken = out.scope.split(" ").includes("openid")
        ? await signIdToken({
            clientId: client.clientId,
            sub: out.user.id,
            authTime: out.authTime, // original auth_time, no nonce (OIDC Core 12.2)
            accessToken: out.access.token,
            claims: claimsForScopes(out.user, out.scope.split(" ")),
          })
        : undefined;
      res.json({
        access_token: out.access.token,
        token_type: "Bearer",
        expires_in: out.access.expiresIn,
        scope: out.scope,
        refresh_token: out.refreshToken,
        ...(idToken ? { id_token: idToken } : {}),
      });
      return;
    }
    if (grantType === undefined) throw new OAuthError("invalid_request", "grant_type is required");
    throw new OAuthError("unsupported_grant_type", "unsupported grant_type");
  });

  router.use(oauthErrorHandler);
  return router;
}
