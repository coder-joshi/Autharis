import { createHash } from "node:crypto";
import { eq } from "drizzle-orm";
import { createLocalJWKSet, jwtVerify } from "jose";
import request from "supertest";
import { beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../../apps/server/src/app.js";
import { hashPassword } from "../../apps/server/src/infrastructure/cryptography/password.js";
import { db } from "../../apps/server/src/infrastructure/database/db.js";
import { accessTokens } from "../../apps/server/src/infrastructure/database/schema.js";
import { clientService } from "../../apps/server/src/modules/clients/client.service.js";
import { userService } from "../../apps/server/src/modules/identity/user.service.js";
import { issueAccessToken } from "../../apps/server/src/modules/tokens/access-token.service.js";
import { resetDatabase } from "../helpers/db.js";
import { csrfFrom } from "../helpers/http.js";

const callback = "https://app.example.com/callback";
const verifier = "v".repeat(43);
const challenge = createHash("sha256").update(verifier).digest("base64url");
const password = "ValidPassword123!";

async function exchangeWithScope(scope: string) {
  const { client } = await clientService.register({
    name: "UserInfo test client",
    type: "public",
    redirectUris: [callback],
  });
  const email = "userinfo@example.com";
  const user = await userService.create({
    email,
    displayName: "Ada Lovelace",
    passwordHash: await hashPassword(password),
    emailVerified: true,
  });
  const app = createApp();
  const agent = request.agent(app);
  const loginCsrf = await csrfFrom(agent, "/login");
  const login = await agent.post("/login").type("form").send({ _csrf: loginCsrf, email, password });
  expect(login.status).toBe(303);

  const params = new URLSearchParams({
    client_id: client.clientId,
    redirect_uri: callback,
    response_type: "code",
    scope,
    state: "userinfo-state",
    code_challenge: challenge,
    code_challenge_method: "S256",
  });
  const authorizePath = `/authorize?${params}`;
  const consent = await agent.get(authorizePath);
  expect(consent.status).toBe(200);
  const consentCsrf = /name="_csrf" value="([^"]+)"/.exec(consent.text)![1]!;
  const approved = await agent
    .post("/consent")
    .type("form")
    .send({ _csrf: consentCsrf, return_to: authorizePath, decision: "allow" });
  expect(approved.status).toBe(303);
  const redirected = await agent.get(approved.headers.location!);
  expect(redirected.status).toBe(302);
  const code = new URL(redirected.headers.location!).searchParams.get("code")!;

  const tokenRes = await request(app).post("/token").type("form").send({
    grant_type: "authorization_code",
    code,
    redirect_uri: callback,
    code_verifier: verifier,
    client_id: client.clientId,
  });
  expect(tokenRes.status).toBe(200);

  return {
    app,
    client,
    user,
    code,
    accessToken: tokenRes.body.access_token as string,
    idToken: tokenRes.body.id_token as string,
  };
}

beforeEach(resetDatabase);

describe("OIDC UserInfo endpoint", () => {
  it("supports GET with Bearer header and returns no-store headers", async () => {
    const { app, user, accessToken } = await exchangeWithScope("openid");
    const res = await request(app).get("/userinfo").set("Authorization", `Bearer ${accessToken}`);
    expect(res.status).toBe(200);
    expect(res.headers["cache-control"]).toBe("no-store");
    expect(res.headers.pragma).toBe("no-cache");
    expect(res.body).toEqual({ sub: user.id });
  });

  it("supports POST with Bearer header and with form access_token", async () => {
    const { app, user, accessToken } = await exchangeWithScope("openid");
    const byHeader = await request(app)
      .post("/userinfo")
      .set("Authorization", `Bearer ${accessToken}`);
    expect(byHeader.status).toBe(200);
    expect(byHeader.body).toEqual({ sub: user.id });

    const byBody = await request(app)
      .post("/userinfo")
      .type("form")
      .send({ access_token: accessToken });
    expect(byBody.status).toBe(200);
    expect(byBody.body).toEqual({ sub: user.id });
  });

  it("returns only claims granted by scope and matches ID token sub", async () => {
    const { app, client, user, accessToken, idToken } = await exchangeWithScope("openid profile");
    const jwks = (await request(app).get("/jwks")).body;
    const { payload } = await jwtVerify(idToken, createLocalJWKSet(jwks), {
      issuer: process.env.AUTHARIS_ISSUER!,
      audience: client.clientId,
      algorithms: ["RS256"],
    });

    const profileRes = await request(app)
      .get("/userinfo")
      .set("Authorization", `Bearer ${accessToken}`);
    expect(profileRes.status).toBe(200);
    expect(profileRes.body.sub).toBe(payload.sub);
    expect(profileRes.body.name).toBe("Ada Lovelace");
    expect(profileRes.body.updated_at).toBe(Math.floor(user.updatedAt.getTime() / 1000));
    expect(profileRes.body.email).toBeUndefined();
    expect(profileRes.body.email_verified).toBeUndefined();
    for (const forbidden of ["id", "passwordHash", "status", "role", "createdAt"]) {
      expect(profileRes.body).not.toHaveProperty(forbidden);
    }

    await resetDatabase();
    const emailFlow = await exchangeWithScope("openid email");
    const emailRes = await request(emailFlow.app)
      .get("/userinfo")
      .set("Authorization", `Bearer ${emailFlow.accessToken}`);
    expect(emailRes.status).toBe(200);
    expect(emailRes.body).toEqual({
      sub: emailFlow.user.id,
      email: emailFlow.user.email,
      email_verified: true,
    });
    for (const forbidden of ["id", "passwordHash", "status", "role", "createdAt"]) {
      expect(emailRes.body).not.toHaveProperty(forbidden);
    }
  });

  it("returns 401 without an error code when no valid credential transport is used", async () => {
    const { app, accessToken } = await exchangeWithScope("openid");

    for (const res of [
      await request(app).get("/userinfo"),
      await request(app).get("/userinfo").set("Authorization", "Basic dXNlcjpwYXNz"),
      await request(app).get(`/userinfo?access_token=${encodeURIComponent(accessToken)}`),
    ]) {
      expect(res.status).toBe(401);
      expect(res.headers["www-authenticate"]).toBe('Bearer realm="autharis"');
      expect(res.headers["www-authenticate"]).not.toContain("error=");
      expect(res.text).toBe("");
    }
  });

  it("rejects unknown, expired, revoked, malformed, and oversized tokens with invalid_token", async () => {
    const { app, accessToken } = await exchangeWithScope("openid");

    for (const bad of [
      "unknown-token",
      "bad token!",
      "a".repeat(600),
      accessToken.slice(0, -1) + (accessToken.endsWith("A") ? "B" : "A"),
    ]) {
      const res = await request(app).get("/userinfo").set("Authorization", `Bearer ${bad}`);
      expect(res.status).toBe(401);
      expect(res.body.error).toBe("invalid_token");
      expect(res.headers["www-authenticate"]).toContain('error="invalid_token"');
    }

    await db.update(accessTokens).set({ expiresAt: new Date(Date.now() - 1000) });
    const expired = await request(app)
      .get("/userinfo")
      .set("Authorization", `Bearer ${accessToken}`);
    expect(expired.status).toBe(401);
    expect(expired.body.error).toBe("invalid_token");

    await db
      .update(accessTokens)
      .set({ expiresAt: new Date(Date.now() + 60_000), revokedAt: new Date() });
    const revoked = await request(app)
      .get("/userinfo")
      .set("Authorization", `Bearer ${accessToken}`);
    expect(revoked.status).toBe(401);
    expect(revoked.body.error).toBe("invalid_token");
  });

  it("rejects requests sending the token in both Authorization header and form body", async () => {
    const { app, accessToken } = await exchangeWithScope("openid");
    const res = await request(app)
      .post("/userinfo")
      .set("Authorization", `Bearer ${accessToken}`)
      .type("form")
      .send({ access_token: accessToken });
    expect(res.status).toBe(400);
    expect(res.body.error).toBe("invalid_request");
  });

  it("rejects tokens for disabled users and disabled clients", async () => {
    const first = await exchangeWithScope("openid");
    await userService.disable(first.user.id);
    const disabledUser = await request(first.app)
      .get("/userinfo")
      .set("Authorization", `Bearer ${first.accessToken}`);
    expect(disabledUser.status).toBe(401);
    expect(disabledUser.body.error).toBe("invalid_token");

    await resetDatabase();
    const second = await exchangeWithScope("openid");
    await clientService.disable(second.client.id);
    const disabledClient = await request(second.app)
      .get("/userinfo")
      .set("Authorization", `Bearer ${second.accessToken}`);
    expect(disabledClient.status).toBe(401);
    expect(disabledClient.body.error).toBe("invalid_token");
  });

  it("returns 403 insufficient_scope when the token lacks openid", async () => {
    const { app, client, user } = await exchangeWithScope("openid");
    await db.delete(accessTokens).where(eq(accessTokens.userId, user.id));
    const { token } = await issueAccessToken({
      clientRef: client.id,
      userId: user.id,
      scope: "profile email",
    });
    const res = await request(app).get("/userinfo").set("Authorization", `Bearer ${token}`);
    expect(res.status).toBe(403);
    expect(res.body.error).toBe("insufficient_scope");
    expect(res.headers["www-authenticate"]).toContain('error="insufficient_scope"');
    expect(res.headers["www-authenticate"]).toContain('scope="openid"');
  });

  it("returns 401 after an authorization code replay revokes the access token", async () => {
    const { app, client, code, accessToken } = await exchangeWithScope("openid");
    const replay = await request(app).post("/token").type("form").send({
      grant_type: "authorization_code",
      code,
      redirect_uri: callback,
      code_verifier: verifier,
      client_id: client.clientId,
    });
    expect(replay.status).toBe(400);
    expect(replay.body.error).toBe("invalid_grant");

    const res = await request(app).get("/userinfo").set("Authorization", `Bearer ${accessToken}`);
    expect(res.status).toBe(401);
    expect(res.body.error).toBe("invalid_token");
  });

  it("adds CORS headers only for active registered redirect origins and handles OPTIONS", async () => {
    const { app, accessToken } = await exchangeWithScope("openid");
    const allowedOrigin = "https://app.example.com";

    const allowedOptions = await request(app).options("/userinfo").set("Origin", allowedOrigin);
    expect(allowedOptions.status).toBe(204);
    expect(allowedOptions.headers["access-control-allow-origin"]).toBe(allowedOrigin);

    const deniedOptions = await request(app)
      .options("/userinfo")
      .set("Origin", "https://evil.example");
    expect(deniedOptions.status).toBe(204);
    expect(deniedOptions.headers["access-control-allow-origin"]).toBeUndefined();

    const allowedGet = await request(app)
      .get("/userinfo")
      .set("Origin", allowedOrigin)
      .set("Authorization", `Bearer ${accessToken}`);
    expect(allowedGet.status).toBe(200);
    expect(allowedGet.headers["access-control-allow-origin"]).toBe(allowedOrigin);
  });
});
