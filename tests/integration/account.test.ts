import { and, eq } from "drizzle-orm";
import request, { type Agent } from "supertest";
import { beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../../apps/server/src/app.js";
import { hashPassword } from "../../apps/server/src/infrastructure/cryptography/password.js";
import { db } from "../../apps/server/src/infrastructure/database/db.js";
import {
  accessTokens,
  auditEvents,
  refreshTokens,
  sessions,
  userConsents,
} from "../../apps/server/src/infrastructure/database/schema.js";
import {
  describeDevice,
  formatRelativeDate,
} from "../../apps/server/src/modules/authentication/account-format.js";
import { clientService } from "../../apps/server/src/modules/clients/client.service.js";
import { userService } from "../../apps/server/src/modules/identity/user.service.js";
import { consentService } from "../../apps/server/src/modules/oauth/consent.service.js";
import { sessionService } from "../../apps/server/src/modules/sessions/session.service.js";
import { issueAccessToken } from "../../apps/server/src/modules/tokens/access-token.service.js";
import { issueRefreshToken } from "../../apps/server/src/modules/tokens/refresh-token.service.js";
import { resetDatabase } from "../helpers/db.js";
import { csrfFrom } from "../helpers/http.js";
import { randomUUID } from "node:crypto";

const PASSWORD = "ValidPassword123!";
const EDGE_WIN_UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0";
const SAFARI_IPHONE_UA =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1";

async function createAndLogin(
  email: string,
  displayName?: string,
  userAgent = EDGE_WIN_UA,
): Promise<{ agent: Agent; userId: string }> {
  const user = await userService.create({
    email,
    displayName,
    passwordHash: await hashPassword(PASSWORD),
    emailVerified: true,
  });
  const agent = request.agent(createApp());
  const csrf = await csrfFrom(agent, "/login");
  const res = await agent
    .post("/login")
    .set("User-Agent", userAgent)
    .type("form")
    .send({ _csrf: csrf, email, password: PASSWORD });
  expect(res.status).toBe(303);
  return { agent, userId: user.id };
}

async function seedAppWithTokens(userId: string, name: string) {
  const { client } = await clientService.register({
    name,
    type: "public",
    grantTypes: ["authorization_code", "refresh_token"],
    redirectUris: [`https://${name.toLowerCase().replace(/\s+/g, "-")}.example.com/cb`],
    allowedScopes: ["openid", "profile", "email", "offline_access"],
  });
  await consentService.grant(userId, client.id, ["openid", "profile", "email", "offline_access"]);
  const familyId = randomUUID();
  await issueAccessToken({
    clientRef: client.id,
    userId,
    scope: "openid profile email",
    refreshFamilyId: familyId,
  });
  await issueRefreshToken({
    clientRef: client.id,
    userId,
    scope: "openid profile email offline_access",
    authTime: new Date(),
    familyId,
  });
  return client;
}

describe("account format helpers", () => {
  it("parses friendly device names without returning raw user agents", () => {
    expect(describeDevice(EDGE_WIN_UA)).toBe("Edge on Windows");
    expect(describeDevice(SAFARI_IPHONE_UA)).toBe("Safari on iPhone");
    expect(
      describeDevice(
        "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36",
      ),
    ).toBe("Chrome on Mac");
    expect(
      describeDevice("Mozilla/5.0 (X11; Linux x86_64; rv:132.0) Gecko/20100101 Firefox/132.0"),
    ).toBe("Firefox on Linux");
    expect(describeDevice("Mozilla/5.0 (Linux; Android 14; Pixel 8) Chrome/131.0.0.0 Mobile")).toBe(
      "Chrome on Android",
    );
    expect(describeDevice("Mozilla/5.0 (iPad; CPU OS 18_1 like Mac OS X) Safari/604.1")).toBe(
      "Safari on iPad",
    );
    expect(describeDevice("node-superagent/9.0.0")).toBe("Unknown device");
    expect(describeDevice(null)).toBe("Unknown device");
    expect(describeDevice("   ")).toBe("Unknown device");
  });

  it("formats dates as today, yesterday, or a short date in UTC", () => {
    const now = new Date("2026-12-28T12:00:00.000Z");
    expect(formatRelativeDate(new Date("2026-12-28T00:05:00.000Z"), now)).toBe("today");
    expect(formatRelativeDate(new Date("2026-12-27T23:55:00.000Z"), now)).toBe("yesterday");
    expect(formatRelativeDate(new Date("2026-12-20T10:00:00.000Z"), now)).toBe("Dec 20, 2026");
  });
});

describe("redesigned /account page", () => {
  beforeEach(resetDatabase);

  it("greets by name with email below when displayName is set", async () => {
    const { agent } = await createAndLogin("sam@example.com", "Sam");
    const res = await agent.get("/account");

    expect(res.status).toBe(200);
    expect(res.text).toContain("<h1>Hi, Sam</h1>");
    expect(res.text).toContain("sam@example.com");
    expect(res.text).toContain("You haven't signed in to any apps yet.");
    expect(res.text).toContain('class="btn btn-secondary btn-auto" href="/forgot-password"');
    expect(res.text).toContain("Change password");
  });

  it("greets by email when there is no displayName", async () => {
    const { agent } = await createAndLogin("noname@example.com");
    const res = await agent.get("/account");

    expect(res.status).toBe(200);
    expect(res.text).toContain("<h1>Hi, noname@example.com</h1>");
    expect(res.text).not.toContain('class="account-email"');
  });

  it("shows friendly device names, relative dates, and hides raw UA, IPs, and ISO timestamps", async () => {
    const { agent, userId } = await createAndLogin("devices@example.com", "Alex", EDGE_WIN_UA);
    const other = await sessionService.create(userId, {
      ip: "203.0.113.42",
      userAgent: SAFARI_IPHONE_UA,
    });
    const appClient = await seedAppWithTokens(userId, "Calendar App");
    const yesterday = new Date(Date.now() - 86_400_000);
    await db
      .update(userConsents)
      .set({ updatedAt: yesterday })
      .where(and(eq(userConsents.userId, userId), eq(userConsents.clientRef, appClient.id)));

    const res = await agent.get("/account");
    expect(res.status).toBe(200);
    expect(res.text).toContain("Edge on Windows");
    expect(res.text).toContain("This device");
    expect(res.text).toContain("Safari on iPhone");
    expect(res.text).toContain("Last used today");
    expect(res.text).toContain("Allowed yesterday");
    expect(res.text).toContain('class="btn-secondary btn-auto">Sign out other devices</button>');

    expect(res.text).not.toContain(EDGE_WIN_UA);
    expect(res.text).not.toContain(SAFARI_IPHONE_UA);
    expect(res.text).not.toContain("203.0.113.42");
    expect(res.text).not.toContain("::ffff:127.0.0.1");
    expect(res.text).not.toContain(other.session.lastSeenAt.toISOString());
    expect(res.text).not.toContain(yesterday.toISOString());
  });

  it("keeps strict CSP unchanged with no inline styles, scripts, or external fonts", async () => {
    const { agent } = await createAndLogin("csp@example.com", "Jordan");
    const res = await agent.get("/account");

    expect(res.status).toBe(200);
    expect(res.headers["cache-control"]).toBe("no-store");
    expect(res.headers["content-security-policy"]).toBe(
      "default-src 'none'; style-src 'self'; img-src 'self' data:; base-uri 'none'; frame-ancestors 'none'; form-action 'self'",
    );
    expect(res.text).not.toMatch(/<script\b/i);
    expect(res.text).not.toMatch(/\bstyle=/i);
    expect(res.text).not.toMatch(/fonts\.googleapis|fonts\.gstatic/i);
  });

  it("lists connected apps, renders confirmation step, and revokes consent plus access/refresh tokens", async () => {
    const { agent, userId } = await createAndLogin("apps@example.com", "Taylor");
    const targetApp = await seedAppWithTokens(userId, "Express example");
    const keptApp = await seedAppWithTokens(userId, "Notes app");

    const accountRes = await agent.get("/account");
    expect(accountRes.status).toBe(200);
    expect(accountRes.text).toContain("Express example");
    expect(accountRes.text).toContain("Allowed today");
    expect(accountRes.text).toContain(`/account/apps/${targetApp.id}/remove`);

    const confirmRes = await agent.get(`/account/apps/${targetApp.id}/remove`);
    expect(confirmRes.status).toBe(200);
    expect(confirmRes.text).toContain("Remove access for Express example?");
    expect(confirmRes.text).toContain('href="/account"');
    const csrfMatch = /name="_csrf" value="([^"]+)"/.exec(confirmRes.text);
    expect(csrfMatch).not.toBeNull();

    const postRes = await agent
      .post(`/account/apps/${targetApp.id}/remove`)
      .type("form")
      .send({ _csrf: csrfMatch![1]! });
    expect(postRes.status).toBe(303);
    expect(postRes.headers.location).toBe("/account");

    // Target app consent deleted and its tokens revoked.
    expect(await consentService.get(userId, targetApp.id)).toBeNull();
    const targetAccess = await db
      .select()
      .from(accessTokens)
      .where(and(eq(accessTokens.userId, userId), eq(accessTokens.clientRef, targetApp.id)));
    const targetRefresh = await db
      .select()
      .from(refreshTokens)
      .where(and(eq(refreshTokens.userId, userId), eq(refreshTokens.clientRef, targetApp.id)));
    expect(targetAccess.length).toBeGreaterThan(0);
    expect(targetAccess.every((t) => t.revokedAt !== null)).toBe(true);
    expect(targetRefresh.length).toBeGreaterThan(0);
    expect(targetRefresh.every((t) => t.revokedAt !== null)).toBe(true);

    // Other app remains intact.
    expect(await consentService.get(userId, keptApp.id)).not.toBeNull();
    const keptAccess = await db
      .select()
      .from(accessTokens)
      .where(and(eq(accessTokens.userId, userId), eq(accessTokens.clientRef, keptApp.id)));
    expect(keptAccess.every((t) => t.revokedAt === null)).toBe(true);

    // Audit event recorded.
    const events = await db
      .select()
      .from(auditEvents)
      .where(eq(auditEvents.eventType, "consent.revoked"));
    expect(events).toHaveLength(1);
    expect(events[0]!.actorUserId).toBe(userId);
    expect(events[0]!.subjectId).toBe(targetApp.id);

    // No longer listed on /account.
    const afterRes = await agent.get("/account");
    expect(afterRes.text).not.toContain("Express example");
    expect(afterRes.text).toContain("Notes app");
  });

  it("enforces session and CSRF token on all account actions", async () => {
    const { agent, userId } = await createAndLogin("csrf-check@example.com", "Morgan");
    const appClient = await seedAppWithTokens(userId, "Protected App");
    const [sess] = await db.select().from(sessions).where(eq(sessions.userId, userId));

    const anon = request.agent(createApp());
    expect((await anon.get(`/account/apps/${appClient.id}/remove`)).status).toBe(303);
    expect(
      (await anon.post(`/account/apps/${appClient.id}/remove`).type("form").send({})).status,
    ).toBe(303);
    expect(
      (await anon.post(`/account/sessions/${sess!.id}/revoke`).type("form").send({})).status,
    ).toBe(303);
    expect((await anon.post("/account/sessions/revoke-others").type("form").send({})).status).toBe(
      303,
    );

    expect(
      (await agent.post(`/account/apps/${appClient.id}/remove`).type("form").send({})).status,
    ).toBe(403);
    expect(
      (await agent.post(`/account/sessions/${sess!.id}/revoke`).type("form").send({})).status,
    ).toBe(403);
    expect((await agent.post("/account/sessions/revoke-others").type("form").send({})).status).toBe(
      403,
    );

    // Consent still present after rejected attempts.
    expect(await consentService.get(userId, appClient.id)).not.toBeNull();
  });

  it("prevents one user from removing another user's app access or session", async () => {
    const alice = await createAndLogin("alice@example.com", "Alice");
    const bob = await createAndLogin("bob@example.com", "Bob");

    const bobOnlyApp = await seedAppWithTokens(bob.userId, "Bob Private App");
    const sharedApp = await seedAppWithTokens(bob.userId, "Shared App");
    await consentService.grant(alice.userId, sharedApp.id, ["openid", "email"]);

    const [bobSession] = await db.select().from(sessions).where(eq(sessions.userId, bob.userId));

    // Alice cannot open confirmation page for an app only Bob consented to.
    const confirmRes = await alice.agent.get(`/account/apps/${bobOnlyApp.id}/remove`);
    expect(confirmRes.status).toBe(404);
    expect(confirmRes.text).not.toContain("Bob Private App");

    // Alice tries POST remove on Bob's private app and the shared app.
    const csrfA = await csrfFrom(alice.agent, "/account");
    const removePrivateRes = await alice.agent
      .post(`/account/apps/${bobOnlyApp.id}/remove`)
      .type("form")
      .send({ _csrf: csrfA });
    expect(removePrivateRes.status).toBe(303);

    const removeSharedRes = await alice.agent
      .post(`/account/apps/${sharedApp.id}/remove`)
      .type("form")
      .send({ _csrf: csrfA });
    expect(removeSharedRes.status).toBe(303);

    // Bob's consents and tokens remain completely untouched.
    expect(await consentService.get(bob.userId, bobOnlyApp.id)).not.toBeNull();
    expect(await consentService.get(bob.userId, sharedApp.id)).not.toBeNull();
    const bobAccess = await db
      .select()
      .from(accessTokens)
      .where(eq(accessTokens.userId, bob.userId));
    const bobRefresh = await db
      .select()
      .from(refreshTokens)
      .where(eq(refreshTokens.userId, bob.userId));
    expect(bobAccess.length).toBeGreaterThan(0);
    expect(bobAccess.every((t) => t.revokedAt === null)).toBe(true);
    expect(bobRefresh.length).toBeGreaterThan(0);
    expect(bobRefresh.every((t) => t.revokedAt === null)).toBe(true);

    // Alice's own consent for the shared app was removed.
    expect(await consentService.get(alice.userId, sharedApp.id)).toBeNull();

    // Alice tries to revoke Bob's session.
    const revokeSessionRes = await alice.agent
      .post(`/account/sessions/${bobSession!.id}/revoke`)
      .type("form")
      .send({ _csrf: csrfA });
    expect(revokeSessionRes.status).toBe(303);
    const [bobSessionAfter] = await db
      .select()
      .from(sessions)
      .where(eq(sessions.id, bobSession!.id));
    expect(bobSessionAfter!.revokedAt).toBeNull();
    expect((await bob.agent.get("/account")).status).toBe(200);
  });

  it("lets a user sign out other devices while keeping the current device signed in", async () => {
    const { agent, userId } = await createAndLogin("multi@example.com", "Casey", EDGE_WIN_UA);
    const second = await sessionService.create(userId, {
      ip: "198.51.100.1",
      userAgent: SAFARI_IPHONE_UA,
    });
    const third = await sessionService.create(userId, { ip: "198.51.100.2", userAgent: undefined });

    const csrf = await csrfFrom(agent, "/account");
    const res = await agent
      .post("/account/sessions/revoke-others")
      .type("form")
      .send({ _csrf: csrf });
    expect(res.status).toBe(303);

    expect(await sessionService.validate(second.token)).toBeNull();
    expect(await sessionService.validate(third.token)).toBeNull();

    const after = await agent.get("/account");
    expect(after.status).toBe(200);
    expect(after.text).not.toContain("Sign out other devices");
  });

  it("returns no user consent data in cross-user audit logs when removing non-owned app", async () => {
    const alice = await createAndLogin("a2@example.com", "Alice");
    const bob = await createAndLogin("b2@example.com", "Bob");
    const bobApp = await seedAppWithTokens(bob.userId, "Bob Only");

    const csrfA = await csrfFrom(alice.agent, "/account");
    await alice.agent.post(`/account/apps/${bobApp.id}/remove`).type("form").send({ _csrf: csrfA });

    const events = await db
      .select()
      .from(auditEvents)
      .where(eq(auditEvents.eventType, "consent.revoked"));
    expect(events).toHaveLength(0);
  });
});
