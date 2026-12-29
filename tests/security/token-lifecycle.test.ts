import { createHash } from "node:crypto";
import { eq } from "drizzle-orm";
import { createLocalJWKSet, jwtVerify } from "jose";
import request, { type Agent } from "supertest";
import { beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../../apps/server/src/app.js";
import { hashPassword } from "../../apps/server/src/infrastructure/cryptography/password.js";
import { sha256Hex } from "../../apps/server/src/infrastructure/cryptography/tokens.js";
import { db } from "../../apps/server/src/infrastructure/database/db.js";
import {
  accessTokens,
  auditEvents,
  refreshTokens,
  sessions,
} from "../../apps/server/src/infrastructure/database/schema.js";
import { setMailer } from "../../apps/server/src/infrastructure/mail/mailer.js";
import {
  requestPasswordReset,
  resetPassword,
} from "../../apps/server/src/modules/authentication/authentication.service.js";
import { clientService } from "../../apps/server/src/modules/clients/client.service.js";
import { userService } from "../../apps/server/src/modules/identity/user.service.js";
import { consentService } from "../../apps/server/src/modules/oauth/consent.service.js";
import { resetDatabase } from "../helpers/db.js";
import { csrfFrom } from "../helpers/http.js";
import { InMemoryMailer } from "../helpers/mailer.js";

const callback = "https://app.example.com/callback";
const verifier = "v".repeat(43);
const challenge = createHash("sha256").update(verifier).digest("base64url");
const password = "ValidPassword123!";

type ClientOpts = {
  type?: "public" | "confidential";
  tokenEndpointAuthMethod?: "client_secret_basic" | "client_secret_post";
  grantTypes?: string[];
  allowedScopes?: string[];
};

async function makeClient(opts: ClientOpts = {}) {
  return clientService.register({
    name: "Lifecycle test client",
    type: opts.type ?? "public",
    tokenEndpointAuthMethod: opts.tokenEndpointAuthMethod,
    redirectUris: [callback],
    grantTypes: opts.grantTypes ?? ["authorization_code", "refresh_token"],
    allowedScopes: opts.allowedScopes ?? ["openid", "profile", "email", "offline_access"],
  });
}

async function signedInAgent(email = "lifecycle@example.com"): Promise<{
  app: ReturnType<typeof createApp>;
  agent: Agent;
  user: Awaited<ReturnType<typeof userService.create>>;
}> {
  const user = await userService.create({
    email,
    displayName: "Ada Lovelace",
    passwordHash: await hashPassword(password),
    emailVerified: true,
  });
  const app = createApp();
  const agent = request.agent(app);
  const csrf = await csrfFrom(agent, "/login");
  const login = await agent.post("/login").type("form").send({ _csrf: csrf, email, password });
  expect(login.status).toBe(303);
  return { app, agent, user };
}

async function obtainCode(
  agent: Agent,
  clientId: string,
  options: { scope?: string; nonce?: string } = {},
) {
  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: callback,
    response_type: "code",
    scope: options.scope ?? "openid profile email offline_access",
    state: "lifecycle-state",
    code_challenge: challenge,
    code_challenge_method: "S256",
  });
  if (options.nonce) params.set("nonce", options.nonce);
  const authorizePath = `/authorize?${params}`;
  const consent = await agent.get(authorizePath);
  expect(consent.status).toBe(200);
  const csrf = /name="_csrf" value="([^"]+)"/.exec(consent.text)![1]!;
  const approved = await agent
    .post("/consent")
    .type("form")
    .send({ _csrf: csrf, return_to: authorizePath, decision: "allow" });
  expect(approved.status).toBe(303);
  const redirected = await agent.get(approved.headers.location!);
  expect(redirected.status).toBe(302);
  return new URL(redirected.headers.location!).searchParams.get("code")!;
}

function authReq(
  app: ReturnType<typeof createApp>,
  path: string,
  fields: Record<string, string>,
  auth: { clientId: string; secret?: string; method: "basic" | "post" | "none" },
) {
  let req = request(app).post(path).type("form");
  const body = { ...fields };
  if (auth.method === "basic") {
    const credentials = `${encodeURIComponent(auth.clientId)}:${encodeURIComponent(auth.secret ?? "")}`;
    req = req.set("Authorization", `Basic ${Buffer.from(credentials).toString("base64")}`);
  } else if (auth.method === "post") {
    body.client_id = auth.clientId;
    body.client_secret = auth.secret ?? "";
  } else {
    body.client_id = auth.clientId;
  }
  return req.send(body);
}

async function exchangeCode(
  opts: {
    clientOpts?: ClientOpts;
    scope?: string;
    nonce?: string;
    email?: string;
  } = {},
) {
  const registered = await makeClient(opts.clientOpts);
  const { app, agent, user } = await signedInAgent(opts.email);
  const code = await obtainCode(agent, registered.client.clientId, {
    scope: opts.scope,
    nonce: opts.nonce,
  });
  const method =
    registered.client.tokenEndpointAuthMethod === "client_secret_basic"
      ? ("basic" as const)
      : registered.client.tokenEndpointAuthMethod === "client_secret_post"
        ? ("post" as const)
        : ("none" as const);
  const auth = {
    clientId: registered.client.clientId,
    secret: registered.clientSecret,
    method,
  };
  const tokenRes = await authReq(
    app,
    "/token",
    {
      grant_type: "authorization_code",
      code,
      redirect_uri: callback,
      code_verifier: verifier,
    },
    auth,
  );
  expect(tokenRes.status).toBe(200);
  return { app, agent, user, client: registered.client, auth, code, tokenRes };
}

beforeEach(resetDatabase);

describe("token lifecycle", () => {
  it("issues a refresh token for offline_access, stores only its hash, and links the access token family", async () => {
    const { tokenRes } = await exchangeCode();
    expect(tokenRes.body.refresh_token).toEqual(expect.any(String));

    const [rt] = await db.select().from(refreshTokens);
    const [at] = await db.select().from(accessTokens);
    expect(rt!.tokenHash).toBe(sha256Hex(tokenRes.body.refresh_token));
    expect(rt!.tokenHash).not.toBe(tokenRes.body.refresh_token);
    expect(at!.refreshFamilyId).toBe(rt!.familyId);
  });

  it("omits refresh_token without offline_access or when the client lacks refresh_token grant", async () => {
    const withoutScope = await exchangeCode({ scope: "openid profile" });
    expect(withoutScope.tokenRes.body.refresh_token).toBeUndefined();

    await resetDatabase();
    const withoutGrant = await exchangeCode({
      clientOpts: {
        grantTypes: ["authorization_code"],
        allowedScopes: ["openid", "profile", "email"],
      },
      scope: "openid profile offline_access",
    });
    expect(withoutGrant.tokenRes.body.refresh_token).toBeUndefined();
  });

  it("rotates refresh tokens, preserves family_id and absolute_expires_at, and signs id_token with original auth_time and no nonce", async () => {
    const { app, client, auth, tokenRes } = await exchangeCode({ nonce: "initial-nonce" });
    const jwks = (await request(app).get("/jwks")).body;
    const original = await jwtVerify(tokenRes.body.id_token, createLocalJWKSet(jwks), {
      issuer: process.env.AUTHARIS_ISSUER!,
      audience: client.clientId,
      algorithms: ["RS256"],
    });
    const [firstRt] = await db.select().from(refreshTokens);

    const rotated = await authReq(
      app,
      "/token",
      { grant_type: "refresh_token", refresh_token: tokenRes.body.refresh_token },
      auth,
    );
    expect(rotated.status).toBe(200);
    expect(rotated.body.refresh_token).not.toBe(tokenRes.body.refresh_token);
    expect(rotated.body.access_token).not.toBe(tokenRes.body.access_token);

    const rows = await db.select().from(refreshTokens);
    expect(rows).toHaveLength(2);
    const oldRow = rows.find((r) => r.id === firstRt!.id)!;
    const newRow = rows.find((r) => r.id !== firstRt!.id)!;
    expect(oldRow.usedAt).toBeInstanceOf(Date);
    expect(newRow.familyId).toBe(oldRow.familyId);
    expect(newRow.absoluteExpiresAt.getTime()).toBe(oldRow.absoluteExpiresAt.getTime());

    const refreshedId = await jwtVerify(rotated.body.id_token, createLocalJWKSet(jwks), {
      issuer: process.env.AUTHARIS_ISSUER!,
      audience: client.clientId,
      algorithms: ["RS256"],
    });
    expect(refreshedId.payload.sub).toBe(original.payload.sub);
    expect(refreshedId.payload.aud).toBe(client.clientId);
    expect(refreshedId.payload.auth_time).toBe(original.payload.auth_time);
    expect(refreshedId.payload.nonce).toBeUndefined();
  });

  it("allows narrowing scope on refresh while preserving the full original grant for later refreshes, and rejects widening", async () => {
    const { app, auth, tokenRes } = await exchangeCode();
    const narrowed = await authReq(
      app,
      "/token",
      {
        grant_type: "refresh_token",
        refresh_token: tokenRes.body.refresh_token,
        scope: "openid email",
      },
      auth,
    );
    expect(narrowed.status).toBe(200);
    expect(narrowed.body.scope).toBe("openid email");

    const widened = await authReq(
      app,
      "/token",
      {
        grant_type: "refresh_token",
        refresh_token: narrowed.body.refresh_token,
        scope: "openid admin",
      },
      auth,
    );
    expect(widened.status).toBe(400);
    expect(widened.body.error).toBe("invalid_scope");

    const fullAgain = await authReq(
      app,
      "/token",
      {
        grant_type: "refresh_token",
        refresh_token: narrowed.body.refresh_token,
        scope: "openid profile email offline_access",
      },
      auth,
    );
    expect(fullAgain.status).toBe(200);
    expect(fullAgain.body.scope).toBe("openid profile email offline_access");
  });

  it("revokes the entire family when an already-used refresh token is replayed", async () => {
    const { app, auth, tokenRes } = await exchangeCode();
    const rotated = await authReq(
      app,
      "/token",
      { grant_type: "refresh_token", refresh_token: tokenRes.body.refresh_token },
      auth,
    );
    expect(rotated.status).toBe(200);

    const replay = await authReq(
      app,
      "/token",
      { grant_type: "refresh_token", refresh_token: tokenRes.body.refresh_token },
      auth,
    );
    expect(replay.status).toBe(400);
    expect(replay.body.error).toBe("invalid_grant");

    const allRefresh = await db.select().from(refreshTokens);
    const allAccess = await db.select().from(accessTokens);
    expect(allRefresh.every((r) => r.revokedAt !== null)).toBe(true);
    expect(allAccess.every((a) => a.revokedAt !== null)).toBe(true);

    const events = await db
      .select()
      .from(auditEvents)
      .where(eq(auditEvents.eventType, "refresh_token.reuse_detected"));
    expect(events).toHaveLength(1);
    expect(JSON.stringify(events[0]!.metadata)).not.toContain(tokenRes.body.refresh_token);
  });

  it("allows one of two concurrent refreshes and revokes the family on the second", async () => {
    const { app, auth, tokenRes } = await exchangeCode();
    const results = await Promise.all([
      authReq(
        app,
        "/token",
        { grant_type: "refresh_token", refresh_token: tokenRes.body.refresh_token },
        auth,
      ),
      authReq(
        app,
        "/token",
        { grant_type: "refresh_token", refresh_token: tokenRes.body.refresh_token },
        auth,
      ),
    ]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 400]);

    const allRefresh = await db.select().from(refreshTokens);
    const allAccess = await db.select().from(accessTokens);
    expect(allRefresh.every((r) => r.revokedAt !== null)).toBe(true);
    expect(allAccess.every((a) => a.revokedAt !== null)).toBe(true);
  });

  it("rejects expired, past-absolute-limit, revoked, foreign-client, disabled-user and disabled-client refresh tokens", async () => {
    const { app, client, user, auth, tokenRes } = await exchangeCode();
    const other = await makeClient();

    // Past expires_at
    await db
      .update(refreshTokens)
      .set({ expiresAt: new Date(Date.now() - 1000) })
      .where(eq(refreshTokens.tokenHash, sha256Hex(tokenRes.body.refresh_token)));
    expect(
      (
        await authReq(
          app,
          "/token",
          { grant_type: "refresh_token", refresh_token: tokenRes.body.refresh_token },
          auth,
        )
      ).body.error,
    ).toBe("invalid_grant");

    // Past absolute_expires_at
    await db
      .update(refreshTokens)
      .set({
        expiresAt: new Date(Date.now() + 60_000),
        absoluteExpiresAt: new Date(Date.now() - 1000),
      })
      .where(eq(refreshTokens.tokenHash, sha256Hex(tokenRes.body.refresh_token)));
    expect(
      (
        await authReq(
          app,
          "/token",
          { grant_type: "refresh_token", refresh_token: tokenRes.body.refresh_token },
          auth,
        )
      ).body.error,
    ).toBe("invalid_grant");

    // Revoked token
    await db
      .update(refreshTokens)
      .set({
        absoluteExpiresAt: new Date(Date.now() + 60_000),
        revokedAt: new Date(),
      })
      .where(eq(refreshTokens.tokenHash, sha256Hex(tokenRes.body.refresh_token)));
    expect(
      (
        await authReq(
          app,
          "/token",
          { grant_type: "refresh_token", refresh_token: tokenRes.body.refresh_token },
          auth,
        )
      ).body.error,
    ).toBe("invalid_grant");

    // Reset to live for remaining checks
    await db
      .update(refreshTokens)
      .set({ revokedAt: null })
      .where(eq(refreshTokens.tokenHash, sha256Hex(tokenRes.body.refresh_token)));

    // Foreign client
    expect(
      (
        await authReq(
          app,
          "/token",
          { grant_type: "refresh_token", refresh_token: tokenRes.body.refresh_token },
          { clientId: other.client.clientId, method: "none" },
        )
      ).body.error,
    ).toBe("invalid_grant");

    // Tampered token (1 character flipped)
    const rt: string = tokenRes.body.refresh_token;
    const tamperedRt = rt.slice(0, -1) + (rt.endsWith("A") ? "B" : "A");
    expect(
      (
        await authReq(
          app,
          "/token",
          { grant_type: "refresh_token", refresh_token: tamperedRt },
          auth,
        )
      ).body.error,
    ).toBe("invalid_grant");

    // Disabled user
    await userService.disable(user.id);
    expect(
      (
        await authReq(
          app,
          "/token",
          { grant_type: "refresh_token", refresh_token: tokenRes.body.refresh_token },
          auth,
        )
      ).body.error,
    ).toBe("invalid_grant");

    // Disabled client
    await clientService.disable(client.id);
    const disabledClient = await authReq(
      app,
      "/token",
      { grant_type: "refresh_token", refresh_token: tokenRes.body.refresh_token },
      auth,
    );
    expect(disabledClient.status).toBe(401);
    expect(disabledClient.body.error).toBe("invalid_client");
  });

  it("revokes the refresh family and access tokens when an authorization code is replayed", async () => {
    const { app, auth, code } = await exchangeCode();
    const replay = await authReq(
      app,
      "/token",
      {
        grant_type: "authorization_code",
        code,
        redirect_uri: callback,
        code_verifier: verifier,
      },
      auth,
    );
    expect(replay.status).toBe(400);
    expect(replay.body.error).toBe("invalid_grant");

    const allRefresh = await db.select().from(refreshTokens);
    const allAccess = await db.select().from(accessTokens);
    expect(allRefresh.every((r) => r.revokedAt !== null)).toBe(true);
    expect(allAccess.every((a) => a.revokedAt !== null)).toBe(true);
  });

  it("handles POST /revoke for refresh tokens, access tokens, unknown/foreign tokens, bad auth and public clients", async () => {
    const { app, auth, tokenRes } = await exchangeCode({
      clientOpts: { type: "confidential", tokenEndpointAuthMethod: "client_secret_basic" },
    });
    const other = await makeClient({
      type: "confidential",
      tokenEndpointAuthMethod: "client_secret_basic",
    });

    // Bad client authentication
    const badAuth = await authReq(
      app,
      "/revoke",
      { token: tokenRes.body.refresh_token },
      { clientId: auth.clientId, secret: "wrong", method: "basic" },
    );
    expect(badAuth.status).toBe(401);
    expect(badAuth.body.error).toBe("invalid_client");

    // Unknown token and foreign client token return 200 with no change
    expect((await authReq(app, "/revoke", { token: "unknown-token" }, auth)).status).toBe(200);
    expect(
      (
        await authReq(
          app,
          "/revoke",
          { token: tokenRes.body.refresh_token },
          { clientId: other.client.clientId, secret: other.clientSecret, method: "basic" },
        )
      ).status,
    ).toBe(200);
    expect(
      (
        await request(app)
          .get("/userinfo")
          .set("Authorization", `Bearer ${tokenRes.body.access_token}`)
      ).status,
    ).toBe(200);

    // Revoking refresh token kills family and access token fails at /userinfo
    const revokedRefresh = await authReq(
      app,
      "/revoke",
      { token: tokenRes.body.refresh_token },
      auth,
    );
    expect(revokedRefresh.status).toBe(200);
    expect(revokedRefresh.text).toBe("");
    expect(
      (
        await request(app)
          .get("/userinfo")
          .set("Authorization", `Bearer ${tokenRes.body.access_token}`)
      ).status,
    ).toBe(401);
    expect((await db.select().from(refreshTokens)).every((r) => r.revokedAt !== null)).toBe(true);

    // Public client revoking an access token only revokes that access token
    await resetDatabase();
    const pub = await exchangeCode();
    const revokeAccess = await authReq(
      pub.app,
      "/revoke",
      { token: pub.tokenRes.body.access_token },
      pub.auth,
    );
    expect(revokeAccess.status).toBe(200);
    const [at] = await db.select().from(accessTokens);
    const [rt] = await db.select().from(refreshTokens);
    expect(at!.revokedAt).toBeInstanceOf(Date);
    expect(rt!.revokedAt).toBeNull();
  });

  it("revokes sessions, access tokens and refresh tokens on disable and password reset", async () => {
    const first = await exchangeCode({ email: "disable@example.com" });
    await userService.disable(first.user.id);
    expect((await db.select().from(sessions)).every((s) => s.revokedAt !== null)).toBe(true);
    expect((await db.select().from(accessTokens)).every((a) => a.revokedAt !== null)).toBe(true);
    expect((await db.select().from(refreshTokens)).every((r) => r.revokedAt !== null)).toBe(true);

    await resetDatabase();
    const second = await exchangeCode({ email: "reset@example.com" });
    const mailer = new InMemoryMailer();
    setMailer(mailer);
    await requestPasswordReset(second.user.email, {});
    const ok = await resetPassword(mailer.tokenOf("reset"), "NewValidPassword123!", {});
    expect(ok).toBe(true);
    expect((await db.select().from(sessions)).every((s) => s.revokedAt !== null)).toBe(true);
    expect((await db.select().from(accessTokens)).every((a) => a.revokedAt !== null)).toBe(true);
    expect((await db.select().from(refreshTokens)).every((r) => r.revokedAt !== null)).toBe(true);
  });

  it("revokes tokens for a user and client when consent is revoked", async () => {
    const { user, client } = await exchangeCode();
    await consentService.revoke(user.id, client.id);
    expect((await db.select().from(accessTokens)).every((a) => a.revokedAt !== null)).toBe(true);
    expect((await db.select().from(refreshTokens)).every((r) => r.revokedAt !== null)).toBe(true);
  });
});
