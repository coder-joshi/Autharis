import { Router, type Request, type Response } from "express";
import { csrfField, escapeHtml, renderPage } from "../../infrastructure/http/html.js";
import { requestContext } from "../../infrastructure/logging/audit.service.js";
import type { Limiters } from "../../infrastructure/rate-limiting/rate-limit.middleware.js";
import { issueCsrfToken, verifyCsrf } from "../../middleware/csrf.js";
import {
  registerUser,
  requestPasswordReset,
  resetPassword,
  verifyEmail,
} from "./authentication.service.js";
import {
  emailOnlySchema,
  registerSchema,
  resetSchema,
  tokenSchema,
} from "./authentication.schema.js";
import { safeReturnTo } from "./return-to.js";
import { describeRequest, type LoginRequestDescription } from "./session.routes.js";

const notice = (
  res: Response,
  title: string,
  message: string,
  status = 200,
  action?: { href: string; label: string },
) =>
  renderPage(res, {
    status,
    title,
    body:
      `<h1>${escapeHtml(title)}</h1><p class="subtitle">${escapeHtml(message)}</p>` +
      (action
        ? `<p class="notice-action"><a class="btn" href="${escapeHtml(action.href)}">${escapeHtml(action.label)}</a></p>`
        : ""),
  });

const errorLine = (msg?: string) =>
  msg ? `<p class="error" role="alert">${escapeHtml(msg)}</p>` : "";

function registerForm(
  req: Request,
  res: Response,
  returnTo: string | null,
  description: LoginRequestDescription,
  error?: string,
) {
  const hidden = returnTo
    ? `<input type="hidden" name="return_to" value="${escapeHtml(returnTo)}">`
    : "";
  const loginHref = returnTo ? `/login?return_to=${encodeURIComponent(returnTo)}` : "/login";
  const intro = description
    ? `<p class="subtitle">Create an account to continue to ${escapeHtml(description.name)}</p>`
    : "";
  return (
    `<h1>Create account</h1>${intro}${errorLine(error)}` +
    `<form method="post" action="/register">${csrfField(issueCsrfToken(req, res))}${hidden}` +
    `<div class="field"><label for="displayName">Name (optional)</label>` +
    `<input id="displayName" name="displayName" maxlength="100" autocomplete="name"></div>` +
    `<div class="field"><label for="email">Email</label>` +
    `<input id="email" name="email" type="email" required maxlength="254" autocomplete="email"></div>` +
    `<div class="field"><label for="password">Password</label>` +
    `<input id="password" name="password" type="password" required minlength="12" maxlength="128" autocomplete="new-password" aria-describedby="password-hint">` +
    `<p id="password-hint" class="hint">12 to 128 characters. Use a long password you don't use elsewhere.</p></div>` +
    `<button type="submit">Create account</button></form>` +
    `<p class="auth-footer">Already have an account? <a href="${escapeHtml(loginHref)}">Sign in</a></p>`
  );
}

function tokenForm(
  req: Request,
  res: Response,
  action: string,
  token: string,
  extra: string,
  button: string,
) {
  return (
    `<form method="post" action="${action}">${csrfField(issueCsrfToken(req, res))}` +
    `<input type="hidden" name="token" value="${escapeHtml(token)}">${extra}<button type="submit">${button}</button></form>`
  );
}

export function createAuthenticationRouter(limiters: Limiters): Router {
  const r = Router();

  r.get("/register", limiters.sessionIp, async (req, res) => {
    const returnTo = safeReturnTo(req.query.return_to);
    const description = await describeRequest(returnTo);
    renderPage(res, {
      title: "Create account",
      body: registerForm(req, res, returnTo, description),
    });
  });

  r.post("/register", limiters.registerIp, verifyCsrf, async (req, res) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const returnTo = safeReturnTo(body.return_to);
    const parsed = registerSchema.safeParse(body);
    if (!parsed.success) {
      const description = await describeRequest(returnTo);
      return renderPage(res, {
        status: 400,
        title: "Create account",
        body: registerForm(
          req,
          res,
          returnTo,
          description,
          "Enter a valid email and a password of 12 to 128 characters.",
        ),
      });
    }
    await registerUser(parsed.data, requestContext(req), returnTo);
    notice(
      res,
      "Check your email",
      "If the address can be used, we sent instructions to it.",
      200,
      {
        href: "/login",
        label: "Back to sign in",
      },
    );
  });

  r.get("/verify-email", limiters.sessionIp, async (req, res) => {
    const parsed = tokenSchema.safeParse(req.query);
    if (!parsed.success)
      return notice(res, "Invalid link", "This link is not valid.", 400, {
        href: "/login",
        label: "Back to sign in",
      });
    const returnTo = safeReturnTo(req.query.return_to);
    const description = await describeRequest(returnTo);
    const intro = description
      ? `<p class="subtitle">Confirm your email to continue to ${escapeHtml(description.name)}.</p>`
      : `<p class="subtitle">Confirm your email address to activate your account.</p>`;
    const extra = returnTo
      ? `<input type="hidden" name="return_to" value="${escapeHtml(returnTo)}">`
      : "";
    renderPage(res, {
      title: "Confirm your email",
      body: `<h1>Confirm your email</h1>${intro}${tokenForm(req, res, "/verify-email", parsed.data.token, extra, "Confirm email")}`,
    });
  });

  r.post("/verify-email", limiters.resetIp, verifyCsrf, async (req, res) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const parsed = tokenSchema.safeParse(body);
    const ok = parsed.success && (await verifyEmail(parsed.data.token, requestContext(req)));
    if (!ok)
      return notice(res, "Link expired", "This link is invalid or has expired.", 400, {
        href: "/login",
        label: "Back to sign in",
      });
    const returnTo = safeReturnTo(body.return_to);
    if (!returnTo) {
      return notice(
        res,
        "Email confirmed",
        "Your email address is confirmed. You can now sign in.",
        200,
        { href: "/login", label: "Back to sign in" },
      );
    }
    const description = await describeRequest(returnTo);
    const loginHref = `/login?return_to=${encodeURIComponent(returnTo)}`;
    const message = description
      ? `Your email address is confirmed. You can now sign in to continue to ${description.name}.`
      : "Your email address is confirmed. You can now sign in.";
    renderPage(res, {
      title: "Email confirmed",
      body:
        `<h1>Email confirmed</h1><p class="subtitle">${escapeHtml(message)}</p>` +
        `<p class="notice-action"><a class="btn" href="${escapeHtml(loginHref)}">Continue to sign in</a></p>`,
    });
  });

  r.get("/forgot-password", limiters.sessionIp, (req, res) =>
    renderPage(res, {
      title: "Reset password",
      body:
        `<h1>Reset password</h1>` +
        `<p class="subtitle">Enter your email address and we will send you a reset link.</p>` +
        `<form method="post" action="/forgot-password">${csrfField(issueCsrfToken(req, res))}` +
        `<div class="field"><label for="email">Email</label>` +
        `<input id="email" name="email" type="email" required maxlength="254" autocomplete="email"></div>` +
        `<button type="submit">Send reset link</button></form>` +
        `<p class="auth-footer"><a href="/login">Back to sign in</a></p>`,
    }),
  );

  r.post(
    "/forgot-password",
    limiters.resetIp,
    limiters.resetEmail,
    verifyCsrf,
    async (req, res) => {
      const parsed = emailOnlySchema.safeParse(req.body ?? {});
      if (parsed.success) await requestPasswordReset(parsed.data.email, requestContext(req));
      // Identical response for valid, unknown and malformed input.
      notice(
        res,
        "Check your email",
        "If an account exists for that address, we sent a reset link.",
        200,
        { href: "/login", label: "Back to sign in" },
      );
    },
  );

  r.get("/reset-password", limiters.sessionIp, (req, res) => {
    const parsed = tokenSchema.safeParse(req.query);
    if (!parsed.success)
      return notice(res, "Invalid link", "This link is not valid.", 400, {
        href: "/login",
        label: "Back to sign in",
      });
    const field =
      `<div class="field"><label for="password">New password</label>` +
      `<input id="password" name="password" type="password" required minlength="12" maxlength="128" autocomplete="new-password" aria-describedby="password-hint">` +
      `<p id="password-hint" class="hint">12 to 128 characters. Use a long password you don't use elsewhere.</p></div>`;
    renderPage(res, {
      title: "Choose a new password",
      body: `<h1>Choose a new password</h1>${tokenForm(req, res, "/reset-password", parsed.data.token, field, "Set password")}`,
    });
  });

  r.post("/reset-password", limiters.resetIp, verifyCsrf, async (req, res) => {
    const parsed = resetSchema.safeParse(req.body ?? {});
    if (!parsed.success)
      return notice(res, "Cannot reset", "Check the password length (12 to 128).", 400, {
        href: "/login",
        label: "Back to sign in",
      });
    const ok = await resetPassword(parsed.data.token, parsed.data.password, requestContext(req));
    if (!ok)
      return notice(res, "Link expired", "This link is invalid or has expired.", 400, {
        href: "/login",
        label: "Back to sign in",
      });
    notice(
      res,
      "Password updated",
      "Your password was changed. Sign in with the new password.",
      200,
      {
        href: "/login",
        label: "Back to sign in",
      },
    );
  });

  return r;
}
