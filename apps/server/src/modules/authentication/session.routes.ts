import { Router, type Request, type Response } from "express";
import { z } from "zod";
import {
  csrfField,
  escapeHtml,
  formActionSource,
  renderPage,
} from "../../infrastructure/http/html.js";
import { audit, requestContext } from "../../infrastructure/logging/audit.service.js";
import type { Limiters } from "../../infrastructure/rate-limiting/rate-limit.middleware.js";
import { issueCsrfToken, verifyCsrf } from "../../middleware/csrf.js";
import { setSessionCookie } from "../sessions/session.cookies.js";
import { requireSession } from "../sessions/session.middleware.js";
import { sessionService } from "../sessions/session.service.js";
import {
  authenticate,
  EmailNotVerifiedError,
  InvalidCredentialsError,
} from "./authentication.service.js";
import { loginSchema } from "./authentication.schema.js";
import { safeReturnTo, stripPromptValue } from "./return-to.js";
import { queryFromUrl, validateAuthorizationRequest } from "../oauth/authorization.service.js";
import { consentService } from "../oauth/consent.service.js";
import { describeDevice, formatRelativeDate } from "./account-format.js";
export type LoginRequestDescription = { name: string; origin: string } | null;

export async function describeRequest(returnTo: string | null): Promise<LoginRequestDescription> {
  if (!returnTo) return null;
  const outcome = await validateAuthorizationRequest(queryFromUrl(returnTo));
  return outcome.kind === "ok"
    ? {
        name: outcome.request.client.name,
        origin: formActionSource(outcome.request.redirectUri),
      }
    : null;
}

function loginPage(
  req: Request,
  res: Response,
  returnTo: string | null,
  description: LoginRequestDescription,
  error?: string,
  status = 200,
) {
  const hidden = returnTo
    ? `<input type="hidden" name="return_to" value="${escapeHtml(returnTo)}">`
    : "";
  const registerHref = returnTo
    ? `/register?return_to=${encodeURIComponent(returnTo)}`
    : "/register";
  renderPage(res, {
    status,
    title: "Sign in",
    formActionOrigins: description ? [description.origin] : [],
    body:
      `<h1>Sign in</h1>` +
      `${description ? `<p class="subtitle">Sign in to continue to ${escapeHtml(description.name)}</p>` : ""}` +
      `${error ? `<p class="error" role="alert">${escapeHtml(error)}</p>` : ""}` +
      `<form method="post" action="/login">${csrfField(issueCsrfToken(req, res))}${hidden}` +
      `<div class="field"><label for="email">Email</label>` +
      `<input id="email" name="email" type="email" required maxlength="254" autocomplete="username"></div>` +
      `<div class="field"><label for="password">Password</label>` +
      `<input id="password" name="password" type="password" required maxlength="128" autocomplete="current-password"></div>` +
      `<p class="form-link"><a href="/forgot-password">Forgot password?</a></p>` +
      `<button type="submit">Sign in</button></form>` +
      `<p class="auth-footer">New here? <a href="${escapeHtml(registerHref)}">Create account</a></p>`,
  });
}
export function createSessionRouter(limiters: Limiters): Router {
  const r = Router();
  r.get("/", (_req, res) => {
    res.redirect(303, "/account");
  });
  r.get("/login", limiters.sessionIp, async (req, res) => {
    const returnTo = safeReturnTo(req.query.return_to);
    return loginPage(req, res, returnTo, await describeRequest(returnTo));
  });
  r.post("/login", limiters.loginIp, limiters.loginEmail, verifyCsrf, async (req, res) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const returnTo = safeReturnTo(body.return_to);
    const description = await describeRequest(returnTo);
    const parsed = loginSchema.safeParse(body);
    if (!parsed.success)
      return loginPage(req, res, returnTo, description, "Enter your email and password.", 400);
    const ctx = requestContext(req);
    try {
      const user = await authenticate(parsed.data.email, parsed.data.password, ctx);
      // New session on every login: prevents session fixation and resets auth_time.
      if (req.auth) await sessionService.revoke(req.auth.session.id);
      const { token, session } = await sessionService.create(user.id, ctx);
      setSessionCookie(res, token);
      await audit(
        "login.succeeded",
        { ...ctx, actorUserId: user.id },
        {
          subjectType: "session",
          subjectId: session.id,
        },
      );
      res.redirect(303, returnTo ? stripPromptValue(returnTo, "login") : "/account");
    } catch (err) {
      if (err instanceof EmailNotVerifiedError) {
        return loginPage(
          req,
          res,
          returnTo,
          description,
          "Confirm your email address first. Check your inbox.",
          403,
        );
      }
      if (err instanceof InvalidCredentialsError) {
        return loginPage(req, res, returnTo, description, "Invalid email or password.", 400);
      }
      throw err;
    }
  });
  r.get("/account", limiters.sessionIp, requireSession, async (req, res) => {
    const auth = req.auth!;
    const csrf = issueCsrfToken(req, res);
    const [apps, list] = await Promise.all([
      consentService.listForUser(auth.user.id),
      sessionService.listActiveForUser(auth.user.id),
    ]);
    const displayName = auth.user.displayName?.trim();
    const greeting = displayName
      ? `<h1>Hi, ${escapeHtml(displayName)}</h1><p class="account-email">${escapeHtml(auth.user.email)}</p>`
      : `<h1>Hi, ${escapeHtml(auth.user.email)}</h1>`;

    const appContent =
      apps.length === 0
        ? `<p class="account-empty">You haven't signed in to any apps yet.</p>`
        : `<ul class="account-list">${apps
            .map(
              (app) =>
                `<li class="account-row">` +
                `<div class="account-row-info">` +
                `<span class="account-row-title">${escapeHtml(app.clientName)}</span>` +
                `<span class="account-row-meta">Allowed ${escapeHtml(formatRelativeDate(app.grantedAt))}</span>` +
                `</div>` +
                `<div class="account-row-action">` +
                `<a class="btn btn-secondary btn-sm" href="/account/apps/${escapeHtml(app.clientRef)}/remove">Remove access</a>` +
                `</div></li>`,
            )
            .join("")}</ul>`;

    const sortedDevices = [...list].sort((a, b) => {
      if (a.id === auth.session.id) return -1;
      if (b.id === auth.session.id) return 1;
      return 0;
    });
    const hasOtherSessions = sortedDevices.some((s) => s.id !== auth.session.id);
    const deviceRows = sortedDevices
      .map((s) => {
        const current = s.id === auth.session.id;
        const meta = current
          ? `<span class="account-row-meta device-current">This device</span>`
          : `<span class="account-row-meta">Last used ${escapeHtml(formatRelativeDate(s.lastSeenAt))}</span>`;
        const action = current
          ? ""
          : `<div class="account-row-action"><form method="post" action="/account/sessions/${escapeHtml(s.id)}/revoke">${csrfField(csrf)}<button type="submit" class="btn-secondary btn-sm">Sign out</button></form></div>`;
        return (
          `<li class="account-row">` +
          `<div class="account-row-info">` +
          `<span class="account-row-title">${escapeHtml(describeDevice(s.userAgent))}</span>` +
          `${meta}</div>${action}</li>`
        );
      })
      .join("");
    const revokeOthers = hasOtherSessions
      ? `<div class="account-card-footer">` +
        `<form method="post" action="/account/sessions/revoke-others">${csrfField(csrf)}` +
        `<button type="submit" class="btn-secondary btn-auto">Sign out other devices</button></form></div>`
      : "";

    renderPage(res, {
      title: "Account",
      layout: "account",
      headerAction: `<form method="post" action="/logout">${csrfField(csrf)}<button type="submit" class="btn-link">Sign out</button></form>`,
      body:
        `<div class="account-greeting">${greeting}</div>` +
        `<section class="card account-card" aria-labelledby="apps-heading">` +
        `<h2 id="apps-heading">Apps you've signed in to</h2>` +
        `<p class="account-card-desc">These can see your name and email.</p>` +
        `${appContent}</section>` +
        `<section class="card account-card" aria-labelledby="devices-heading">` +
        `<h2 id="devices-heading">Your devices</h2>` +
        `<ul class="account-list">${deviceRows}</ul>` +
        `${revokeOthers}</section>` +
        `<section class="card account-card" aria-labelledby="password-heading">` +
        `<div class="account-split">` +
        `<div class="account-row-info">` +
        `<h2 id="password-heading">Password</h2>` +
        `<p class="account-card-desc">We'll email you a link to change it.</p>` +
        `</div>` +
        `<div class="account-row-action">` +
        `<a class="btn btn-secondary btn-auto" href="/forgot-password">Change password</a>` +
        `</div></div></section>`,
    });
  });
  r.get("/account/apps/:clientRef/remove", limiters.sessionIp, requireSession, async (req, res) => {
    const id = z.uuid().safeParse(req.params.clientRef);
    const app = id.success
      ? await consentService.getForUserWithClient(req.auth!.user.id, id.data)
      : null;
    if (!app) {
      return renderPage(res, {
        status: 404,
        title: "App not found",
        body:
          `<h1>App not found</h1>` +
          `<p class="subtitle">This app isn't connected to your account.</p>` +
          `<p class="notice-action"><a class="btn" href="/account">Back to your account</a></p>`,
      });
    }
    const name = escapeHtml(app.clientName);
    renderPage(res, {
      title: "Remove access",
      body:
        `<h1>Remove access for ${name}?</h1>` +
        `<p class="subtitle">${name} will no longer be able to access your account. You'll need to allow it again next time you sign in to it.</p>` +
        `<form method="post" action="/account/apps/${escapeHtml(app.clientRef)}/remove">${csrfField(issueCsrfToken(req, res))}` +
        `<div class="button-row">` +
        `<a class="btn btn-secondary" href="/account">Cancel</a>` +
        `<button type="submit" class="btn-danger">Remove access</button>` +
        `</div></form>`,
    });
  });
  r.post(
    "/account/apps/:clientRef/remove",
    limiters.sessionIp,
    requireSession,
    verifyCsrf,
    async (req, res) => {
      const id = z.uuid().safeParse(req.params.clientRef);
      if (id.success) {
        const removed = await consentService.revoke(req.auth!.user.id, id.data);
        if (removed) {
          await audit(
            "consent.revoked",
            { ...requestContext(req), actorUserId: req.auth!.user.id },
            { subjectType: "client", subjectId: id.data },
          );
        }
      }
      res.redirect(303, "/account");
    },
  );
  r.post(
    "/account/sessions/:id/revoke",
    limiters.sessionIp,
    requireSession,
    verifyCsrf,
    async (req, res) => {
      const id = z.uuid().safeParse(req.params.id);
      if (id.success) await sessionService.revoke(id.data, req.auth!.user.id);
      res.redirect(303, "/account");
    },
  );
  r.post(
    "/account/sessions/revoke-others",
    limiters.sessionIp,
    requireSession,
    verifyCsrf,
    async (req, res) => {
      await sessionService.revokeAllForUser(req.auth!.user.id, req.auth!.session.id);
      res.redirect(303, "/account");
    },
  );
  return r;
}
