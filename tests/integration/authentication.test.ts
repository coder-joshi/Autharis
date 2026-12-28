import { sql, eq } from "drizzle-orm";
import request, { type Agent } from "supertest";
import { beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../../apps/server/src/app.js";
import {
  hashPassword,
  verifyPassword,
} from "../../apps/server/src/infrastructure/cryptography/password.js";
import { sha256Hex } from "../../apps/server/src/infrastructure/cryptography/tokens.js";
import { db } from "../../apps/server/src/infrastructure/database/db.js";
import { auditEvents, users } from "../../apps/server/src/infrastructure/database/schema.js";
import { setMailer } from "../../apps/server/src/infrastructure/mail/mailer.js";
import {
  authenticate,
  EmailNotVerifiedError,
  InvalidCredentialsError,
  registerUser,
  requestPasswordReset,
  resetPassword,
  verifyEmail,
} from "../../apps/server/src/modules/authentication/authentication.service.js";
import { clientService } from "../../apps/server/src/modules/clients/client.service.js";
import { userService } from "../../apps/server/src/modules/identity/user.service.js";
import { resetDatabase } from "../helpers/db.js";
import { csrfFrom } from "../helpers/http.js";
import { InMemoryMailer } from "../helpers/mailer.js";

describe("Authentication integration tests", () => {
  let agent: Agent;
  let mailer: InMemoryMailer;

  beforeEach(async () => {
    await resetDatabase();
    mailer = new InMemoryMailer();
    setMailer(mailer);
    agent = request.agent(createApp());
  });

  it("Password hashing: hash differs from input, correct verifies, wrong fails, malformed returns false, NFKC-equivalent verify", async () => {
    const password = "CorrectHorseBatteryStaple!";
    const hash = await hashPassword(password);

    // Hash differs from input
    expect(hash).not.toBe(password);

    // Correct password verifies
    expect(await verifyPassword(password, hash)).toBe(true);

    // Wrong password fails
    expect(await verifyPassword("WrongPassword123!", hash)).toBe(false);

    // Malformed hash returns false
    expect(await verifyPassword(password, "malformed-hash-string")).toBe(false);
    expect(await verifyPassword(password, "$argon2id$v=19$m=65536,t=3,p=4$badhash")).toBe(false);

    // NFKC-equivalent passwords verify
    // Combining character sequence vs precomposed character
    const composed = "caf\u00E9Password123!";
    const decomposed = "cafe\u0301Password123!";
    expect(composed).not.toBe(decomposed);

    const hashComposed = await hashPassword(composed);
    expect(await verifyPassword(decomposed, hashComposed)).toBe(true);
  });

  it("Register new email: one user row, stored hash starts with $argon2id$, one verification mail", async () => {
    const email = "alice@example.com";
    const password = "validPassword123!";
    const csrf = await csrfFrom(agent, "/register");

    const res = await agent.post("/register").send({
      email,
      password,
      _csrf: csrf,
    });
    expect(res.status).toBe(200);

    const userRows = await db
      .select()
      .from(users)
      .where(eq(users.emailNormalized, "alice@example.com"));
    expect(userRows).toHaveLength(1);
    expect(userRows[0]!.passwordHash).toMatch(/^\$argon2id\$/);

    expect(mailer.sent).toHaveLength(1);
    expect(mailer.sent[0]!.kind).toBe("verify");
    expect(mailer.sent[0]!.to).toBe(email);
  });

  it("Register existing email: still one user row, 'duplicate' mail sent, HTTP body identical to new-email response", async () => {
    const email = "bob@example.com";
    const password = "validPassword123!";

    const csrf1 = await csrfFrom(agent, "/register");
    const res1 = await agent.post("/register").send({
      email,
      password,
      _csrf: csrf1,
    });
    expect(res1.status).toBe(200);

    const csrf2 = await csrfFrom(agent, "/register");
    const res2 = await agent.post("/register").send({
      email,
      password,
      _csrf: csrf2,
    });
    expect(res2.status).toBe(200);

    // HTTP body identical to the new-email response
    expect(res2.text).toBe(res1.text);

    // Still one user row
    const userRows = await db
      .select()
      .from(users)
      .where(eq(users.emailNormalized, "bob@example.com"));
    expect(userRows).toHaveLength(1);

    // "duplicate" mail sent
    expect(mailer.sent).toHaveLength(2);
    expect(mailer.sent[1]!.kind).toBe("duplicate");
    expect(mailer.sent[1]!.to).toBe(email);
  });

  it("Register without CSRF field: returns 403", async () => {
    const res = await agent.post("/register").send({
      email: "nocsrf@example.com",
      password: "validPassword123!",
    });
    expect(res.status).toBe(403);
  });

  it("Register with weak password (11 chars): 400, no user created", async () => {
    const email = "weakpw@example.com";
    const csrf = await csrfFrom(agent, "/register");

    const res = await agent.post("/register").send({
      email,
      password: "shortpass11", // 11 characters
      _csrf: csrf,
    });
    expect(res.status).toBe(400);

    const userRows = await db
      .select()
      .from(users)
      .where(eq(users.emailNormalized, "weakpw@example.com"));
    expect(userRows).toHaveLength(0);
  });

  it("authenticate: wrong password, unknown email, disabled user all throw InvalidCredentialsError", async () => {
    const email = "authtest@example.com";
    const password = "validPassword123!";
    const ctx = { ip: "127.0.0.1" };

    const csrf = await csrfFrom(agent, "/register");
    await agent.post("/register").send({ email, password, _csrf: csrf });

    // Wrong password
    await expect(authenticate(email, "incorrectPassword123!", ctx)).rejects.toBeInstanceOf(
      InvalidCredentialsError,
    );

    // Unknown email
    await expect(authenticate("unknown@example.com", password, ctx)).rejects.toBeInstanceOf(
      InvalidCredentialsError,
    );

    // Disabled user
    const user = await userService.findByEmail(email);
    expect(user).not.toBeNull();
    await userService.disable(user!.id);

    await expect(authenticate(email, password, ctx)).rejects.toBeInstanceOf(
      InvalidCredentialsError,
    );
  });

  it("authenticate: correct password, unverified throws EmailNotVerifiedError; after verifyEmail returns the user", async () => {
    const email = "unverified@example.com";
    const password = "validPassword123!";
    const ctx = { ip: "127.0.0.1" };

    const csrf = await csrfFrom(agent, "/register");
    await agent.post("/register").send({ email, password, _csrf: csrf });

    // Throws EmailNotVerifiedError
    await expect(authenticate(email, password, ctx)).rejects.toBeInstanceOf(EmailNotVerifiedError);

    // After verifyEmail returns the user
    const token = mailer.tokenOf("verify");
    const verified = await verifyEmail(token, ctx);
    expect(verified).toBe(true);

    const authenticatedUser = await authenticate(email, password, ctx);
    expect(authenticatedUser).toBeDefined();
    expect(authenticatedUser.email).toBe(email);
    expect(authenticatedUser.emailVerifiedAt).not.toBeNull();
  });

  it("verifyEmail: token works once; second use returns false; expired token returns false; reset token is rejected for verification", async () => {
    const email = "tokenverify@example.com";
    const password = "validPassword123!";
    const ctx = { ip: "127.0.0.1" };

    const csrf = await csrfFrom(agent, "/register");
    await agent.post("/register").send({ email, password, _csrf: csrf });
    const token = mailer.tokenOf("verify");

    // Token works once
    expect(await verifyEmail(token, ctx)).toBe(true);

    // Second use returns false
    expect(await verifyEmail(token, ctx)).toBe(false);

    // Expired token (set expires_at to the past in SQL) returns false
    const email2 = "tokenexpired@example.com";
    const csrf2 = await csrfFrom(agent, "/register");
    await agent.post("/register").send({ email: email2, password, _csrf: csrf2 });
    const token2 = mailer.tokenOf("verify");

    await db.execute(
      sql`UPDATE email_tokens SET expires_at = now() - interval '1 hour' WHERE token_hash = ${sha256Hex(token2)}`,
    );
    expect(await verifyEmail(token2, ctx)).toBe(false);

    // A reset token is rejected for verification
    const user = await userService.findByEmail(email);
    await requestPasswordReset(user!.email, ctx);
    const resetToken = mailer.tokenOf("reset");

    expect(await verifyEmail(resetToken, ctx)).toBe(false);
  });

  it("Reset flow: unknown email sends no mail but returns same page; valid token changes password; old fails, new works; token second use fails; newer request invalidates older link", async () => {
    const email = "resetflow@example.com";
    const oldPassword = "initialPassword123!";
    const ctx = { ip: "127.0.0.1" };

    // Register and verify user
    const csrfReg = await csrfFrom(agent, "/register");
    await agent.post("/register").send({ email, password: oldPassword, _csrf: csrfReg });
    await verifyEmail(mailer.tokenOf("verify"), ctx);

    // Unknown email sends no mail but returns the same page
    const mailCountBefore = mailer.sent.length;
    const csrfForgot1 = await csrfFrom(agent, "/forgot-password");
    const resUnknown = await agent
      .post("/forgot-password")
      .send({ email: "unknown@example.com", _csrf: csrfForgot1 });

    expect(mailer.sent.length).toBe(mailCountBefore);

    const csrfForgot2 = await csrfFrom(agent, "/forgot-password");
    const resKnown = await agent.post("/forgot-password").send({ email, _csrf: csrfForgot2 });

    expect(resUnknown.text).toBe(resKnown.text);

    // A newer request invalidates the older link
    const firstResetToken = mailer.tokenOf("reset");
    const csrfForgot3 = await csrfFrom(agent, "/forgot-password");
    await agent.post("/forgot-password").send({ email, _csrf: csrfForgot3 });
    const secondResetToken = mailer.tokenOf("reset");
    expect(secondResetToken).not.toBe(firstResetToken);

    // Using older link fails (invalidated by newer request)
    expect(await resetPassword(firstResetToken, "newPassword12345!", ctx)).toBe(false);

    // Valid token changes the password
    const newPassword = "newPassword12345!";
    const csrfResetValid = await csrfFrom(
      agent,
      `/reset-password?token=${encodeURIComponent(secondResetToken)}`,
    );
    const resValid = await agent.post("/reset-password").send({
      token: secondResetToken,
      password: newPassword,
      _csrf: csrfResetValid,
    });
    expect(resValid.status).toBe(200);

    // Old password fails, new works
    await expect(authenticate(email, oldPassword, ctx)).rejects.toBeInstanceOf(
      InvalidCredentialsError,
    );
    const authenticated = await authenticate(email, newPassword, ctx);
    expect(authenticated).toBeDefined();
    expect(authenticated.email).toBe(email);

    // Token second use fails
    const csrfResetAgain = await csrfFrom(
      agent,
      `/reset-password?token=${encodeURIComponent(secondResetToken)}`,
    );
    const resSecondUse = await agent.post("/reset-password").send({
      token: secondResetToken,
      password: "anotherPassword123!",
      _csrf: csrfResetAgain,
    });
    expect(resSecondUse.status).toBe(400);
    expect(await resetPassword(secondResetToken, "anotherPassword123!", ctx)).toBe(false);
  });

  it("GET /verify-email?token=...: does not consume the token (a later POST still succeeds)", async () => {
    const email = "getverify@example.com";
    const password = "validPassword123!";

    const csrf = await csrfFrom(agent, "/register");
    await agent.post("/register").send({ email, password, _csrf: csrf });
    const token = mailer.tokenOf("verify");

    // GET /verify-email?token=... does not consume token
    const getRes = await agent.get(`/verify-email?token=${encodeURIComponent(token)}`);
    expect(getRes.status).toBe(200);
    expect(getRes.text).toContain("Confirm email");

    // A later POST still succeeds
    const csrfPost = await csrfFrom(agent, `/verify-email?token=${encodeURIComponent(token)}`);
    const postRes = await agent.post("/verify-email").send({
      token,
      _csrf: csrfPost,
    });
    expect(postRes.status).toBe(200);
    expect(postRes.text).toContain("Email confirmed");
  });

  it("Rate limit: createApp({ limits: { registerIp: 2 } }): third POST returns 429", async () => {
    const limitedApp = createApp({ limits: { registerIp: 2 } });
    const limitedAgent = request.agent(limitedApp);

    const csrf1 = await csrfFrom(limitedAgent, "/register");
    const res1 = await limitedAgent.post("/register").send({
      email: "rl1@example.com",
      password: "validPassword123!",
      _csrf: csrf1,
    });
    expect(res1.status).toBe(200);

    const csrf2 = await csrfFrom(limitedAgent, "/register");
    const res2 = await limitedAgent.post("/register").send({
      email: "rl2@example.com",
      password: "validPassword123!",
      _csrf: csrf2,
    });
    expect(res2.status).toBe(200);

    const csrf3 = await csrfFrom(limitedAgent, "/register");
    const res3 = await limitedAgent.post("/register").send({
      email: "rl3@example.com",
      password: "validPassword123!",
      _csrf: csrf3,
    });
    expect(res3.status).toBe(429);
  });

  it("Audit: login.failed row exists after a failed login and its metadata contains no password", async () => {
    const email = "auditfailure@example.com";
    const attemptedSecret = "superSecretPasswordThatMustNotLeak123!";
    const ctx = { ip: "192.168.1.100", userAgent: "test-client" };

    await expect(authenticate(email, attemptedSecret, ctx)).rejects.toBeInstanceOf(
      InvalidCredentialsError,
    );

    const rows = await db
      .select()
      .from(auditEvents)
      .where(eq(auditEvents.eventType, "login.failed"));

    expect(rows.length).toBeGreaterThan(0);
    const lastEvent = rows[rows.length - 1]!;
    expect(lastEvent.ip).toBe("192.168.1.100");

    const metadataStr = JSON.stringify(lastEvent.metadata);
    expect(metadataStr).not.toContain(attemptedSecret);
    expect(metadataStr).not.toContain("password");
  });

  it("Registration return_to flow: preserves return_to from /login to /register, into email link, through /verify-email, and back to /login while naming the app", async () => {
    const redirectUri = "https://app.example.com/callback";
    const { client } = await clientService.register({
      name: "Demo App",
      type: "public",
      redirectUris: [redirectUri],
      requireConsent: true,
      grantTypes: ["authorization_code"],
      allowedScopes: ["openid", "profile"],
    });
    const authorizeParams = new URLSearchParams({
      client_id: client.clientId,
      redirect_uri: redirectUri,
      response_type: "code",
      scope: "openid profile",
      state: "reg-state",
      code_challenge: "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM",
      code_challenge_method: "S256",
    });
    const authorizePath = `/authorize?${authorizeParams.toString()}`;

    // 1. /authorize redirects signed-out user to /login?return_to=...
    const authRes = await agent.get(authorizePath);
    expect(authRes.status).toBe(303);
    const loginPath = authRes.headers.location!;
    expect(loginPath).toBe(`/login?return_to=${encodeURIComponent(authorizePath)}`);

    // 2. /login preserves return_to on the "Create account" link
    const loginPageRes = await agent.get(loginPath);
    expect(loginPageRes.status).toBe(200);
    const regLinkMatch = /href="([^"]*\/register[^"]*)"/.exec(loginPageRes.text);
    expect(regLinkMatch).not.toBeNull();
    const regPath = regLinkMatch![1]!;
    expect(regPath).toBe(`/register?return_to=${encodeURIComponent(authorizePath)}`);

    // 3. GET /register names the requesting app, keeps hidden return_to and preserves it on Sign in link
    const regPageRes = await agent.get(regPath);
    expect(regPageRes.status).toBe(200);
    expect(regPageRes.text).toContain("Demo App");
    expect(regPageRes.text).toContain('name="return_to"');
    expect(regPageRes.text).toContain(
      `href="/login?return_to=${encodeURIComponent(authorizePath)}"`,
    );
    const regCsrf = /name="_csrf" value="([^"]+)"/.exec(regPageRes.text)![1]!;

    // 4. Invalid POST /register preserves return_to and app name
    const badRegRes = await agent.post("/register").type("form").send({
      email: "newuser@example.com",
      password: "short",
      return_to: authorizePath,
      _csrf: regCsrf,
    });
    expect(badRegRes.status).toBe(400);
    expect(badRegRes.text).toContain("Demo App");
    expect(badRegRes.text).toContain('name="return_to"');
    const regCsrf2 = /name="_csrf" value="([^"]+)"/.exec(badRegRes.text)![1]!;

    // 5. Valid POST /register keeps "Check your email" wording and puts return_to in verification link
    const email = "newuser@example.com";
    const password = "validPassword123!";
    const okRegRes = await agent.post("/register").type("form").send({
      email,
      password,
      return_to: authorizePath,
      _csrf: regCsrf2,
    });
    expect(okRegRes.status).toBe(200);
    expect(okRegRes.text).toContain("Check your email");
    expect(okRegRes.text).toContain("If the address can be used, we sent instructions to it.");

    // Duplicate registration with return_to returns identical response
    const dupCsrf = await csrfFrom(agent, regPath);
    const dupRegRes = await agent.post("/register").type("form").send({
      email,
      password,
      return_to: authorizePath,
      _csrf: dupCsrf,
    });
    expect(dupRegRes.status).toBe(200);
    expect(dupRegRes.text).toBe(okRegRes.text);

    // Verification email link carries return_to
    const verifyMail = mailer.sent.find((m) => m.kind === "verify")!;
    const verifyUrl = new URL(verifyMail.link!);
    expect(verifyUrl.pathname).toBe("/verify-email");
    expect(verifyUrl.searchParams.get("return_to")).toBe(authorizePath);
    const verifyToken = verifyUrl.searchParams.get("token")!;

    // 6. GET /verify-email names the requesting app, keeps hidden return_to, does not consume token
    const verifyPath = `${verifyUrl.pathname}${verifyUrl.search}`;
    const getVerifyRes = await agent.get(verifyPath);
    expect(getVerifyRes.status).toBe(200);
    expect(getVerifyRes.text).toContain("Demo App");
    expect(getVerifyRes.text).toContain('name="return_to"');
    const verifyCsrf = /name="_csrf" value="([^"]+)"/.exec(getVerifyRes.text)![1]!;

    // 7. POST /verify-email shows "Continue to sign in" linking to /login?return_to=... and names the app
    const postVerifyRes = await agent.post("/verify-email").type("form").send({
      token: verifyToken,
      return_to: authorizePath,
      _csrf: verifyCsrf,
    });
    expect(postVerifyRes.status).toBe(200);
    expect(postVerifyRes.text).toContain("Email confirmed");
    expect(postVerifyRes.text).toContain("Demo App");
    const continueMatch = /href="([^"]+)">Continue to sign in<\/a>/.exec(postVerifyRes.text);
    expect(continueMatch).not.toBeNull();
    expect(continueMatch![1]).toBe(`/login?return_to=${encodeURIComponent(authorizePath)}`);

    // 8. Signing in via that link redirects back to the authorization request
    const finalLoginCsrf = await csrfFrom(agent, continueMatch![1]!);
    const finalLoginRes = await agent.post("/login").type("form").send({
      email,
      password,
      return_to: authorizePath,
      _csrf: finalLoginCsrf,
    });
    expect(finalLoginRes.status).toBe(303);
    expect(finalLoginRes.headers.location).toBe(authorizePath);
  });

  it("External and invalid return_to values are ignored at every registration and verification step", async () => {
    const invalidValues = ["https://evil.com", "//evil.com", "/other", "/authorize?\\bad"];
    const { client } = await clientService.register({
      name: "Secret App",
      type: "public",
      redirectUris: ["https://app.example.com/cb"],
      requireConsent: true,
      grantTypes: ["authorization_code"],
      allowedScopes: ["openid"],
    });

    for (let i = 0; i < invalidValues.length; i++) {
      const bad = invalidValues[i]!;
      const email = `safe${i}@example.com`;
      const password = "validPassword123!";

      // /login drops invalid return_to from register link
      const loginRes = await agent.get(`/login?return_to=${encodeURIComponent(bad)}`);
      expect(loginRes.text).toContain('href="/register"');

      // GET /register ignores invalid return_to
      const regGet = await agent.get(`/register?return_to=${encodeURIComponent(bad)}`);
      expect(regGet.status).toBe(200);
      expect(regGet.text).not.toContain('name="return_to"');
      expect(regGet.text).toContain('href="/login"');

      // POST /register drops invalid return_to from verification link
      const regCsrf = /name="_csrf" value="([^"]+)"/.exec(regGet.text)![1]!;
      const regPost = await agent.post("/register").type("form").send({
        email,
        password,
        return_to: bad,
        _csrf: regCsrf,
      });
      expect(regPost.status).toBe(200);
      const lastVerify = [...mailer.sent].reverse().find((m) => m.kind === "verify")!;
      const verifyUrl = new URL(lastVerify.link!);
      expect(verifyUrl.searchParams.has("return_to")).toBe(false);
      const token = verifyUrl.searchParams.get("token")!;

      // GET /verify-email ignores invalid return_to
      const verifyGet = await agent.get(
        `/verify-email?token=${encodeURIComponent(token)}&return_to=${encodeURIComponent(bad)}`,
      );
      expect(verifyGet.status).toBe(200);
      expect(verifyGet.text).not.toContain('name="return_to"');

      // POST /verify-email ignores invalid return_to and does not render Continue link
      const verifyCsrf = /name="_csrf" value="([^"]+)"/.exec(verifyGet.text)![1]!;
      const verifyPost = await agent.post("/verify-email").type("form").send({
        token,
        return_to: bad,
        _csrf: verifyCsrf,
      });
      expect(verifyPost.status).toBe(200);
      expect(verifyPost.text).toContain("Email confirmed");
      expect(verifyPost.text).not.toContain("Continue to sign in");
    }

    // Direct registerUser call also sanitizes external return_to
    await registerUser(
      { email: "direct@example.com", password: "validPassword123!" },
      { ip: "127.0.0.1" },
      "https://evil.com/steal",
    );
    const directVerify = [...mailer.sent].reverse().find((m) => m.to === "direct@example.com")!;
    expect(new URL(directVerify.link!).searchParams.has("return_to")).toBe(false);

    // Unregistered redirect_uri does not display client name on /register or /verify-email
    const spoofedReturnTo = `/authorize?client_id=${client.clientId}&redirect_uri=https://evil.test/cb`;
    const spoofReg = await agent.get(`/register?return_to=${encodeURIComponent(spoofedReturnTo)}`);
    expect(spoofReg.text).not.toContain("Secret App");
    const directToken = new URL(directVerify.link!).searchParams.get("token")!;
    const spoofVerify = await agent.get(
      `/verify-email?token=${encodeURIComponent(directToken)}&return_to=${encodeURIComponent(spoofedReturnTo)}`,
    );
    expect(spoofVerify.text).not.toContain("Secret App");
  });

  it("Registration without return_to: omits return_to from email link and omits Continue link after verification", async () => {
    const email = "noreturn@example.com";
    const password = "validPassword123!";
    const regGet = await agent.get("/register");
    expect(regGet.text).not.toContain('name="return_to"');
    const csrf = /name="_csrf" value="([^"]+)"/.exec(regGet.text)![1]!;

    const regPost = await agent
      .post("/register")
      .type("form")
      .send({ email, password, _csrf: csrf });
    expect(regPost.status).toBe(200);
    expect(regPost.text).toContain("Check your email");

    const verifyMail = mailer.sent.find((m) => m.kind === "verify")!;
    expect(new URL(verifyMail.link!).searchParams.has("return_to")).toBe(false);
    const token = mailer.tokenOf("verify");

    const verifyCsrf = await csrfFrom(agent, `/verify-email?token=${encodeURIComponent(token)}`);
    const verifyPost = await agent.post("/verify-email").type("form").send({
      token,
      _csrf: verifyCsrf,
    });
    expect(verifyPost.status).toBe(200);
    expect(verifyPost.text).toContain("Email confirmed");
    expect(verifyPost.text).not.toContain("Continue to sign in");
  });
});
