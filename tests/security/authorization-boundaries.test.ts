import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { eq } from "drizzle-orm";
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
  users,
} from "../../apps/server/src/infrastructure/database/schema.js";
import { safeReturnTo } from "../../apps/server/src/modules/authentication/return-to.js";
import { clientService } from "../../apps/server/src/modules/clients/client.service.js";
import { userService } from "../../apps/server/src/modules/identity/user.service.js";
import { issueAccessToken } from "../../apps/server/src/modules/tokens/access-token.service.js";
import { issueRefreshToken } from "../../apps/server/src/modules/tokens/refresh-token.service.js";
import { resetDatabase } from "../helpers/db.js";
import { csrfFrom } from "../helpers/http.js";
import { randomUUID } from "node:crypto";

const execFileAsync = promisify(execFile);

const PASSWORD = "AdminPassword123!";
const SAMPLE_UUID = "00000000-0000-4000-8000-000000000001";

const ADMIN_ROUTES: {
  method: "get" | "post" | "patch";
  path: string;
  body?: Record<string, unknown>;
}[] = [
  { method: "get", path: "/admin/api/csrf" },
  { method: "get", path: "/admin/api/me" },
  { method: "get", path: "/admin/api/clients" },
  {
    method: "post",
    path: "/admin/api/clients",
    body: {
      name: "Test",
      type: "confidential",
      redirectUris: ["https://app.example.com/cb"],
    },
  },
  { method: "get", path: `/admin/api/clients/${SAMPLE_UUID}` },
  { method: "patch", path: `/admin/api/clients/${SAMPLE_UUID}`, body: { name: "Updated" } },
  { method: "post", path: `/admin/api/clients/${SAMPLE_UUID}/disable` },
  { method: "post", path: `/admin/api/clients/${SAMPLE_UUID}/enable` },
  {
    method: "post",
    path: `/admin/api/clients/${SAMPLE_UUID}/rotate-secret`,
    body: { overlapSeconds: 0 },
  },
  { method: "get", path: "/admin/api/users" },
  { method: "post", path: `/admin/api/users/${SAMPLE_UUID}/disable` },
  { method: "post", path: `/admin/api/users/${SAMPLE_UUID}/enable` },
  { method: "post", path: `/admin/api/users/${SAMPLE_UUID}/revoke-sessions` },
  { method: "get", path: `/admin/api/users/${SAMPLE_UUID}/sessions` },
  { method: "get", path: "/admin/api/audit" },
];

async function createAndLogin(
  email: string,
  role: "user" | "admin" = "admin",
): Promise<{
  agent: Agent;
  userId: string;
  csrf: string;
}> {
  const user = await userService.create({
    email,
    passwordHash: await hashPassword(PASSWORD),
    role,
    emailVerified: true,
  });

  const agent = request.agent(createApp());
  const loginCsrf = await csrfFrom(agent, "/login");
  const loginRes = await agent
    .post("/login")
    .type("form")
    .send({ _csrf: loginCsrf, email, password: PASSWORD });
  expect(loginRes.status).toBe(303);

  let csrf = "";
  if (role === "admin") {
    const csrfRes = await agent.get("/admin/api/csrf");
    expect(csrfRes.status).toBe(200);
    csrf = csrfRes.body.token;
  }

  return { agent, userId: user.id, csrf };
}

function send(agent: Agent, method: "get" | "post" | "patch", path: string) {
  return agent[method](path);
}

beforeEach(resetDatabase);

describe("admin authorization boundaries", () => {
  it("returns 401 JSON for every admin route with no session", async () => {
    const app = createApp();
    for (const route of ADMIN_ROUTES) {
      const req = request(app)[route.method](route.path);
      if (route.body) req.send(route.body);
      const res = await req;
      expect(res.status, `${route.method.toUpperCase()} ${route.path}`).toBe(401);
      expect(res.headers["content-type"]).toMatch(/application\/json/i);
      expect(res.body).toEqual({ error: "unauthenticated" });
    }
  });

  it("returns 403 JSON for every admin route as a normal user", async () => {
    const { agent } = await createAndLogin("normal@example.com", "user");
    for (const route of ADMIN_ROUTES) {
      const req = send(agent, route.method, route.path);
      if (route.body) req.send(route.body);
      const res = await req;
      expect(res.status, `${route.method.toUpperCase()} ${route.path}`).toBe(403);
      expect(res.headers["content-type"]).toMatch(/application\/json/i);
      expect(res.body).toEqual({ error: "forbidden" });
    }
  });

  it("rejects admin writes without X-CSRF-Token with 403", async () => {
    const { agent } = await createAndLogin("admin@example.com", "admin");
    const writes = ADMIN_ROUTES.filter((r) => r.method !== "get");
    for (const route of writes) {
      const req = send(agent, route.method, route.path);
      if (route.body) req.send(route.body);
      const res = await req;
      expect(res.status, `${route.method.toUpperCase()} ${route.path}`).toBe(403);
    }
  });

  it("rejects admin write with foreign Origin header with 403", async () => {
    const { agent, csrf } = await createAndLogin("admin@example.com", "admin");
    const res = await agent
      .post("/admin/api/clients")
      .set("X-CSRF-Token", csrf)
      .set("Origin", "https://evil.example")
      .send({
        name: "Evil",
        type: "confidential",
        redirectUris: ["https://app.example.com/cb"],
      });
    expect(res.status).toBe(403);
  });

  it("rejects admin write when auth_time is an hour old with 403 reauthentication_required", async () => {
    const { agent, userId, csrf } = await createAndLogin("admin@example.com", "admin");
    await db
      .update(sessions)
      .set({ authTime: new Date(Date.now() - 60 * 60 * 1000) })
      .where(eq(sessions.userId, userId));

    const res = await agent
      .post("/admin/api/clients")
      .set("X-CSRF-Token", csrf)
      .send({
        name: "StaleAuth",
        type: "confidential",
        redirectUris: ["https://app.example.com/cb"],
      });
    expect(res.status).toBe(403);
    expect(res.body).toEqual({ error: "reauthentication_required" });
  });

  it("takes effect immediately when an admin is demoted or disabled mid-session", async () => {
    const demoted = await createAndLogin("demoted@example.com", "admin");
    expect((await demoted.agent.get("/admin/api/me")).status).toBe(200);
    await userService.setRole(demoted.userId, "user");
    const afterDemote = await demoted.agent.get("/admin/api/me");
    expect(afterDemote.status).toBe(403);

    const disabled = await createAndLogin("disabled-admin@example.com", "admin");
    expect((await disabled.agent.get("/admin/api/me")).status).toBe(200);
    await userService.disable(disabled.userId);
    const afterDisable = await disabled.agent.get("/admin/api/me");
    expect(afterDisable.status).toBe(401);
  });

  it("creates a client with secret once and never returns secret or hash on GET", async () => {
    const { agent, csrf } = await createAndLogin("admin@example.com", "admin");
    const created = await agent
      .post("/admin/api/clients")
      .set("X-CSRF-Token", csrf)
      .send({
        name: "Portal",
        type: "confidential",
        redirectUris: ["https://portal.example.com/callback"],
      });

    expect(created.status).toBe(201);
    expect(typeof created.body.clientSecret).toBe("string");
    expect(created.body.clientSecret).toHaveLength(43);

    const fetched = await agent.get(`/admin/api/clients/${created.body.client.id}`);
    expect(fetched.status).toBe(200);
    const serialized = JSON.stringify(fetched.body);
    expect(serialized).not.toContain(created.body.clientSecret);
    expect(serialized).not.toContain("secretHash");
    expect(serialized).not.toContain("secret_hash");
  });

  it("returns 400 for invalid client config, limit=101, and malformed uuid", async () => {
    const { agent, csrf } = await createAndLogin("admin@example.com", "admin");

    const badClient = await agent
      .post("/admin/api/clients")
      .set("X-CSRF-Token", csrf)
      .send({
        name: "Bad",
        type: "public",
        requirePkce: false,
        redirectUris: ["https://app.example.com/cb"],
      });
    expect(badClient.status).toBe(400);
    expect(badClient.body.error).toBe("invalid_request");

    const badLimit = await agent.get("/admin/api/clients?limit=101");
    expect(badLimit.status).toBe(400);
    expect(badLimit.body.error).toBe("invalid_request");

    const badUuid = await agent.get("/admin/api/clients/not-a-uuid");
    expect(badUuid.status).toBe(400);
    expect(badUuid.body.error).toBe("invalid_request");
  });

  it("ignores type on PATCH and rejects invalid resulting combinations with 400", async () => {
    const { agent, csrf } = await createAndLogin("admin@example.com", "admin");
    const created = await agent
      .post("/admin/api/clients")
      .set("X-CSRF-Token", csrf)
      .send({
        name: "Spa",
        type: "public",
        redirectUris: ["https://spa.example.com/cb"],
      });
    expect(created.status).toBe(201);
    const id = created.body.client.id as string;

    const patchedType = await agent
      .patch(`/admin/api/clients/${id}`)
      .set("X-CSRF-Token", csrf)
      .send({ type: "confidential", name: "Spa Renamed" });
    expect(patchedType.status).toBe(200);
    expect(patchedType.body.client.type).toBe("public");
    expect(patchedType.body.client.name).toBe("Spa Renamed");

    const badPatch = await agent
      .patch(`/admin/api/clients/${id}`)
      .set("X-CSRF-Token", csrf)
      .send({ requirePkce: false });
    expect(badPatch.status).toBe(400);
    expect(badPatch.body.error).toBe("invalid_request");
  });

  it("returns 409 when disabling self or the last active admin", async () => {
    const { agent, userId, csrf } = await createAndLogin("solo@example.com", "admin");
    const selfRes = await agent
      .post(`/admin/api/users/${userId}/disable`)
      .set("X-CSRF-Token", csrf);
    expect(selfRes.status).toBe(409);

    // Another admin cannot disable the last active admin either (simulate by having a
    // second admin call disable? If there are 2 admins, 1 is not the last. So verify
    // the last-admin guard when only 1 active admin exists in the DB via service directly.)
    const { adminService, ConflictError } =
      await import("../../apps/server/src/modules/admin/admin.service.js");
    await expect(
      adminService.disableUser(userId, { actorUserId: randomUUID() }),
    ).rejects.toBeInstanceOf(ConflictError);
  });

  it("disables another user and revokes their sessions and tokens", async () => {
    const admin = await createAndLogin("admin@example.com", "admin");
    const target = await createAndLogin("victim@example.com", "user");
    const { client } = await clientService.register({
      name: "App",
      type: "confidential",
      redirectUris: ["https://app.example.com/cb"],
      grantTypes: ["authorization_code", "refresh_token"],
      allowedScopes: ["openid", "offline_access"],
    });
    const access = await issueAccessToken({
      clientRef: client.id,
      userId: target.userId,
      scope: "openid offline_access",
    });
    await issueRefreshToken({
      clientRef: client.id,
      userId: target.userId,
      scope: "openid offline_access",
      authTime: new Date(),
      familyId: randomUUID(),
    });

    const disableRes = await admin.agent
      .post(`/admin/api/users/${target.userId}/disable`)
      .set("X-CSRF-Token", admin.csrf);
    expect(disableRes.status).toBe(200);

    const accountRes = await target.agent.get("/account");
    expect(accountRes.status).toBe(303);
    expect(accountRes.headers.location).toBe("/login");

    const userInfoRes = await request(createApp())
      .get("/userinfo")
      .set("Authorization", `Bearer ${access.token}`);
    expect(userInfoRes.status).toBe(401);

    const [at] = await db.select().from(accessTokens).where(eq(accessTokens.userId, target.userId));
    expect(at?.revokedAt).not.toBeNull();

    const [rt] = await db
      .select()
      .from(refreshTokens)
      .where(eq(refreshTokens.userId, target.userId));
    expect(rt?.revokedAt).not.toBeNull();
  });

  it("rotates client secret with overlap so both secrets work until overlap ends", async () => {
    const { agent, csrf } = await createAndLogin("admin@example.com", "admin");
    const created = await agent
      .post("/admin/api/clients")
      .set("X-CSRF-Token", csrf)
      .send({
        name: "Rotating",
        type: "confidential",
        redirectUris: ["https://app.example.com/cb"],
      });
    expect(created.status).toBe(201);
    const id = created.body.client.id as string;
    const oldSecret = created.body.clientSecret as string;

    const rotated = await agent
      .post(`/admin/api/clients/${id}/rotate-secret`)
      .set("X-CSRF-Token", csrf)
      .send({ overlapSeconds: 3600 });
    expect(rotated.status).toBe(200);
    const newSecret = rotated.body.clientSecret as string;
    expect(newSecret).not.toBe(oldSecret);

    expect(await clientService.verifySecret(id, oldSecret)).toBe(true);
    expect(await clientService.verifySecret(id, newSecret)).toBe(true);
  });

  it("writes one audit event per admin write with no secrets in metadata", async () => {
    const { agent, csrf } = await createAndLogin("admin@example.com", "admin");
    const target = await userService.create({ email: "target@example.com", emailVerified: true });

    const created = await agent
      .post("/admin/api/clients")
      .set("X-CSRF-Token", csrf)
      .send({
        name: "Audited",
        type: "confidential",
        redirectUris: ["https://app.example.com/cb"],
      });
    const clientId = created.body.client.id as string;
    const secret1 = created.body.clientSecret as string;

    await agent
      .patch(`/admin/api/clients/${clientId}`)
      .set("X-CSRF-Token", csrf)
      .send({ name: "Audited2" });
    await agent.post(`/admin/api/clients/${clientId}/disable`).set("X-CSRF-Token", csrf);
    await agent.post(`/admin/api/clients/${clientId}/enable`).set("X-CSRF-Token", csrf);
    const rotated = await agent
      .post(`/admin/api/clients/${clientId}/rotate-secret`)
      .set("X-CSRF-Token", csrf)
      .send({ overlapSeconds: 0 });
    const secret2 = rotated.body.clientSecret as string;

    await agent.post(`/admin/api/users/${target.id}/revoke-sessions`).set("X-CSRF-Token", csrf);
    await agent.post(`/admin/api/users/${target.id}/disable`).set("X-CSRF-Token", csrf);
    await agent.post(`/admin/api/users/${target.id}/enable`).set("X-CSRF-Token", csrf);

    const rows = await db.select().from(auditEvents);
    const adminEvents = rows.filter((r) => r.eventType.startsWith("admin."));
    expect(adminEvents.map((e) => e.eventType).sort()).toEqual([
      "admin.client_created",
      "admin.client_disabled",
      "admin.client_enabled",
      "admin.client_secret_rotated",
      "admin.client_updated",
      "admin.user_access_revoked",
      "admin.user_disabled",
      "admin.user_enabled",
    ]);

    const allMeta = JSON.stringify(adminEvents.map((e) => e.metadata));
    expect(allMeta).not.toContain(secret1);
    expect(allMeta).not.toContain(secret2);

    const auditRes = await agent.get("/admin/api/audit?eventType=admin.client_created&limit=10");
    expect(auditRes.status).toBe(200);
    expect(auditRes.body.events).toHaveLength(1);
  });

  it("sends no Access-Control-Allow-Origin header on any admin route", async () => {
    const { agent, csrf } = await createAndLogin("admin@example.com", "admin");
    for (const route of ADMIN_ROUTES) {
      const req = send(agent, route.method, route.path)
        .set("Origin", "https://evil.example")
        .set("X-CSRF-Token", csrf);
      if (route.body) req.send(route.body);
      const res = await req;
      expect(
        res.headers["access-control-allow-origin"],
        `${route.method.toUpperCase()} ${route.path}`,
      ).toBeUndefined();
    }
  });

  it("validates admin paths in safeReturnTo", () => {
    expect(safeReturnTo("/admin")).toBe("/admin");
    expect(safeReturnTo("/admin/clients")).toBe("/admin/clients");
    expect(safeReturnTo("//admin")).toBeNull();
    expect(safeReturnTo("/admin\\evil")).toBeNull();
    expect(safeReturnTo("/administrator")).toBeNull();
  });

  it("CLI creates an admin for a new email and does not duplicate on rerun", async () => {
    const env = { ...process.env };

    const first = await execFileAsync(
      process.execPath,
      ["--import", "tsx", "apps/server/src/cli/create-admin.ts", "boss@example.com"],
      { env },
    );
    expect(first.stdout).toContain("/reset-password?token=");

    const second = await execFileAsync(
      process.execPath,
      ["--import", "tsx", "apps/server/src/cli/create-admin.ts", "BOSS@example.com"],
      { env },
    );
    expect(second.stdout).toContain("/reset-password?token=");

    const allUsers = await db.select().from(users);
    expect(allUsers).toHaveLength(1);
    expect(allUsers[0]!.role).toBe("admin");
    expect(allUsers[0]!.emailNormalized).toBe("boss@example.com");
  });
});
