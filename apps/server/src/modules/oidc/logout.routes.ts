import { Router, type Request, type Response } from "express";
import {
  csrfField,
  escapeHtml,
  formActionSource,
  renderPage,
} from "../../infrastructure/http/html.js";
import { audit, requestContext } from "../../infrastructure/logging/audit.service.js";
import type { Limiters } from "../../infrastructure/rate-limiting/rate-limit.middleware.js";
import { issueCsrfToken, verifyCsrf } from "../../middleware/csrf.js";
import { buildClientRedirect } from "../oauth/authorization.service.js";
import { clearSessionCookie } from "../sessions/session.cookies.js";
import { sessionService } from "../sessions/session.service.js";
import { resolveLogoutRequest } from "./logout.service.js";

const PARAMS = ["id_token_hint", "client_id", "post_logout_redirect_uri", "state"] as const;

function errorPage(res: Response, message: string) {
  renderPage(res, {
    status: 400,
    title: "Sign-out error",
    body: `<h1>Sign-out error</h1><p>${escapeHtml(message)}</p>`,
  });
}

async function finish(req: Request, res: Response, raw: Record<string, unknown>) {
  const parsed = await resolveLogoutRequest(raw);
  if (!parsed.ok) return errorPage(res, parsed.message);
  if (req.auth) {
    await sessionService.revoke(req.auth.session.id);
    await audit(
      "logout",
      { ...requestContext(req), actorUserId: req.auth.user.id },
      { subjectType: "session", subjectId: req.auth.session.id },
    );
  }
  clearSessionCookie(res);
  if (parsed.redirectUri) {
    return res.redirect(303, buildClientRedirect(parsed.redirectUri, { state: parsed.state }));
  }
  if (!parsed.hadParams) return res.redirect(303, "/login");
  renderPage(res, {
    title: "Signed out",
    body: "<h1>Signed out</h1><p>You have been signed out of Autharis.</p>",
  });
}

export function createLogoutRouter(limiters: Limiters): Router {
  const r = Router();
  r.get("/logout", limiters.sessionIp, async (req, res) => {
    const raw = req.query as Record<string, unknown>;
    const parsed = await resolveLogoutRequest(raw);
    if (!parsed.ok) return errorPage(res, parsed.message);
    if (!req.auth) return finish(req, res, raw); // nothing to confirm
    const hidden = PARAMS.filter((k) => typeof raw[k] === "string")
      .map((k) => `<input type="hidden" name="${k}" value="${escapeHtml(raw[k] as string)}">`)
      .join("");
    renderPage(res, {
      title: "Sign out",
      formActionOrigins: parsed.redirectUri ? [formActionSource(parsed.redirectUri)] : [],
      body:
        `<h1>Sign out of Autharis?</h1><form method="post" action="/logout">` +
        `${csrfField(issueCsrfToken(req, res))}${hidden}<button type="submit">Sign out</button></form>`,
    });
  });
  r.post("/logout", limiters.sessionIp, verifyCsrf, (req, res) =>
    finish(req, res, (req.body ?? {}) as Record<string, unknown>),
  );
  return r;
}
