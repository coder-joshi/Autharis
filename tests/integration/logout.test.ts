import { createHash } from "node:crypto";
import { SignJWT } from "jose";
import request from "supertest";
import { beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../../apps/server/src/app.js";
import { hashPassword } from "../../apps/server/src/infrastructure/cryptography/password.js";
import {
  getSigningKey,
  SIGNING_ALG,
} from "../../apps/server/src/infrastructure/cryptography/signing-keys.js";
import { db } from "../../apps/server/src/infrastructure/database/db.js";
import { refreshTokens, sessions } from "../../apps/server/src/infrastructure/database/schema.js";
import { clientService } from "../../apps/server/src/modules/clients/client.service.js";
import { userService } from "../../apps/server/src/modules/identity/user.service.js";
import { sessionCookieName } from "../../apps/server/src/modules/sessions/session.cookies.js";
import { resetDatabase } from "../helpers/db.js";
import { csrfFrom } from "../helpers/http.js";

const callback = "https://app.example.com/callback";
const postLogoutUri = "https://app.example.com/logged-out";
const verifier = "v".repeat(43);
const challenge = createHash("sha256").update(verifier).digest("base64url");
const password = "ValidPassword123!";

async function setupSignedInWithIdToken() {
  const { client } = await clientService.register({
    name: "Logout test client",
    type: "public",
    redirectUris: [callback],
    postLogoutRedirectUris: [postLogoutUri],
    grantTypes: ["authorization_code", "refresh_token"],
    allowedScopes: ["openid", "profile", "email", "offline_access"],
  });
  const email = "logout@example.com";
  const user = await userService.create({
    email,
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
    scope: "openid offline_access",
    state: "st",
    code_challenge: challenge,
    code_challenge_method: "S256",
  });
  const authorizePath = `/authorize?${params}`;
  const consent = await agent.get(authorizePath);
  const consentCsrf = /name="_csrf" value="([^"]+)"/.exec(consent.text)![1]!;
  const approved = await agent
    .post("/consent")
    .type("form")
    .send({ _csrf: consentCsrf, return_to: authorizePath, decision: "allow" });
  const redirected = await agent.get(approved.headers.location!);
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
    agent,
    user,
    client,
    idToken: tokenRes.body.id_token as string,
    refreshToken: tokenRes.body.refresh_token as string,
  };
}

beforeEach(resetDatabase);

describe("RP-Initiated Logout", () => {
  it("shows a confirmation page on GET /logout when signed in without changing the session", async () => {
    const { agent } = await setupSignedInWithIdToken();
    const res = await agent.get("/logout");
    expect(res.status).toBe(200);
    expect(res.text).toContain("Sign out of Autharis?");
    expect(res.text).toContain('name="_csrf"');

    const [session] = await db.select().from(sessions);
    expect(session!.revokedAt).toBeNull();
  });

  it("revokes the session, clears the cookie, redirects to /login, and leaves offline refresh tokens alive", async () => {
    const { agent } = await setupSignedInWithIdToken();
    const csrf = await csrfFrom(agent, "/logout");
    const res = await agent.post("/logout").type("form").send({ _csrf: csrf });
    expect(res.status).toBe(303);
    expect(res.headers.location).toBe("/login");

    const setCookie = res.headers["set-cookie"] ?? [];
    const cleared = (Array.isArray(setCookie) ? setCookie : [setCookie]).find((c: string) =>
      c.startsWith(`${sessionCookieName}=`),
    );
    expect(cleared).toBeDefined();

    const [session] = await db.select().from(sessions);
    expect(session!.revokedAt).toBeInstanceOf(Date);
    const [rt] = await db.select().from(refreshTokens);
    expect(rt!.revokedAt).toBeNull();
  });

  it("redirects to a registered post_logout_redirect_uri with state for valid and expired id_token_hint", async () => {
    const { agent, user, client, idToken } = await setupSignedInWithIdToken();
    const csrf = await csrfFrom(agent, "/logout");
    const valid = await agent.post("/logout").type("form").send({
      _csrf: csrf,
      id_token_hint: idToken,
      post_logout_redirect_uri: postLogoutUri,
      state: "bye-1",
    });
    expect(valid.status).toBe(303);
    expect(valid.headers.location).toBe(`${postLogoutUri}?state=bye-1`);

    // Expired id_token_hint is still accepted
    const { kid, privateKey } = await getSigningKey();
    const past = Math.floor(Date.now() / 1000) - 3600 * 24 * 30;
    const expiredHint = await new SignJWT({})
      .setProtectedHeader({ alg: SIGNING_ALG, kid })
      .setIssuer(process.env.AUTHARIS_ISSUER!)
      .setSubject(user.id)
      .setAudience(client.clientId)
      .setIssuedAt(past - 600)
      .setExpirationTime(past)
      .sign(privateKey);

    const expiredRes = await agent.get(
      `/logout?${new URLSearchParams({
        id_token_hint: expiredHint,
        post_logout_redirect_uri: postLogoutUri,
        state: "bye-2",
      })}`,
    );
    expect(expiredRes.status).toBe(303);
    expect(expiredRes.headers.location).toBe(`${postLogoutUri}?state=bye-2`);
  });

  it("rejects unregistered redirect URI, mismatched client_id, tampered hint, and URI without hint or client_id without revoking the session", async () => {
    const { agent, idToken } = await setupSignedInWithIdToken();
    const tampered = `${idToken.slice(0, -2)}xx`;

    const cases: Record<string, string>[] = [
      { id_token_hint: idToken, post_logout_redirect_uri: "https://evil.example/out" },
      {
        id_token_hint: idToken,
        client_id: "other-client",
        post_logout_redirect_uri: postLogoutUri,
      },
      { id_token_hint: tampered, post_logout_redirect_uri: postLogoutUri },
      { post_logout_redirect_uri: postLogoutUri },
    ];

    for (const query of cases) {
      const res = await agent.get(`/logout?${new URLSearchParams(query)}`);
      expect(res.status).toBe(400);
      expect(res.headers.location).toBeUndefined();
      const [session] = await db.select().from(sessions);
      expect(session!.revokedAt).toBeNull();
    }
  });
});
