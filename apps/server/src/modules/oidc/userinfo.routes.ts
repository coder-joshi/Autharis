import { Router, type Request, type Response } from "express";
import type { Limiters } from "../../infrastructure/rate-limiting/rate-limit.middleware.js";
import { registeredOriginCors } from "../../middleware/cors-registered-origins.js";
import { OAuthError, oauthErrorHandler } from "../oauth/oauth.errors.js";
import { lookupAccessToken } from "../tokens/access-token.service.js";
import { claimsForScopes } from "./claims.service.js";

// RFC 6750 b64token characters only.
const B64TOKEN = /^[A-Za-z0-9\-._~+/]+=*$/;

/** Header or POST form body, never both, never the query string. */
function bearerFrom(req: Request): string | null {
  const header = req.get("authorization");
  const fromHeader =
    header && /^bearer\s+/i.test(header) ? header.replace(/^bearer\s+/i, "").trim() : undefined;
  const body = req.body as Record<string, unknown> | undefined;
  const fromBody =
    req.method === "POST" &&
    req.is("application/x-www-form-urlencoded") &&
    typeof body?.access_token === "string"
      ? body.access_token
      : undefined;
  if (fromHeader !== undefined && fromBody !== undefined) {
    throw new OAuthError("invalid_request", "send the access token by one method only");
  }
  return fromHeader ?? fromBody ?? null;
}

export function createUserInfoRouter(limiters: Limiters): Router {
  const r = Router();
  r.use("/userinfo", registeredOriginCors);

  const handler = async (req: Request, res: Response) => {
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("Pragma", "no-cache");

    const token = bearerFrom(req);
    if (!token) {
      // RFC 6750 section 3.1: no credentials means no error code.
      res.status(401).setHeader("WWW-Authenticate", 'Bearer realm="autharis"');
      res.end();
      return;
    }

    const found =
      B64TOKEN.test(token) && token.length <= 512 ? await lookupAccessToken(token) : null;
    if (!found) {
      throw new OAuthError("invalid_token", "the access token is invalid or expired", 401, {
        "WWW-Authenticate": 'Bearer realm="autharis", error="invalid_token"',
      });
    }

    const scopes = found.token.scope.split(" ");
    if (!scopes.includes("openid")) {
      throw new OAuthError("insufficient_scope", "the openid scope is required", 403, {
        "WWW-Authenticate": 'Bearer realm="autharis", error="insufficient_scope", scope="openid"',
      });
    }

    // sub is the same value as in the ID token; the rest comes only from the claims mapper.
    res.json({ sub: found.user.id, ...claimsForScopes(found.user, scopes) });
  };

  r.get("/userinfo", limiters.tokenIp, handler);
  r.post("/userinfo", limiters.tokenIp, handler);
  r.use(oauthErrorHandler);
  return r;
}
