import { eq } from "drizzle-orm";
import request from "supertest";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../../apps/server/src/infrastructure/cryptography/password.js", async (importOriginal) => {
  const real =
    await importOriginal<
      typeof import("../../apps/server/src/infrastructure/cryptography/password.js")
    >();
  return { ...real, verifyPassword: vi.fn(real.verifyPassword) };
});

import { createApp } from "../../apps/server/src/app.js";
import {
  hashPassword,
  verifyPassword,
} from "../../apps/server/src/infrastructure/cryptography/password.js";
import { sha256Hex } from "../../apps/server/src/infrastructure/cryptography/tokens.js";
import { db } from "../../apps/server/src/infrastructure/database/db.js";
import { sessions } from "../../apps/server/src/infrastructure/database/schema.js";
import { setMailer } from "../../apps/server/src/infrastructure/mail/mailer.js";
import {
  authenticate,
  InvalidCredentialsError,
  requestPasswordReset,
  resetPassword,
} from "../../apps/server/src/modules/authentication/authentication.service.js";
import { userService } from "../../apps/server/src/modules/identity/user.service.js";
import { sessionCookieName } from "../../apps/server/src/modules/sessions/session.cookies.js";
import { resetDatabase } from "../helpers/db.js";
import { csrfFrom } from "../helpers/http.js";
import { InMemoryMailer } from "../helpers/mailer.js";

const password = "ValidPassword123!";
const ctx = { ip: "127.0.0.1", userAgent: "security-test" };

function cookieValue(setCookie: string | string[] | undefined, name: string): string {
  const list = Array.isArray(setCookie) ? setCookie : setCookie ? [setCookie] : [];
  const raw = list.find((c) => c.startsWith(`${name}=`)) ?? "";
  const match = new RegExp(`^${name}=([^;]+)`).exec(raw);
  return match ? match[1]! : "";
}

async function createVerifiedUser(email: string, pw = password) {
  return userService.create({
    email,
    passwordHash: await hashPassword(pw),
    emailVerified: true,
  });
}

beforeEach(async () => {
  await resetDatabase();
  vi.clearAllMocks();
});

describe("session security", () => {
  it("prevents user A from revoking user B's session", async () => {
    const userA = await createVerifiedUser("alice@example.com");
    const userB = await createVerifiedUser("bob@example.com");
    const app = createApp();

    const agentA = request.agent(app);
    const csrfA = await csrfFrom(agentA, "/login");
    expect(
      (
        await agentA
          .post("/login")
          .type("form")
          .send({ _csrf: csrfA, email: userA.email, password })
      ).status,
    ).toBe(303);

    const agentB = request.agent(app);
    const csrfB = await csrfFrom(agentB, "/login");
    expect(
      (
        await agentB
          .post("/login")
          .type("form")
          .send({ _csrf: csrfB, email: userB.email, password })
      ).status,
    ).toBe(303);

    const [sessionB] = await db.select().from(sessions).where(eq(sessions.userId, userB.id));
    const accountCsrfA = await csrfFrom(agentA, "/account");
    const res = await agentA
      .post(`/account/sessions/${sessionB!.id}/revoke`)
      .type("form")
      .send({ _csrf: accountCsrfA });

    expect(res.status).toBe(303);
    const [sessionBAfter] = await db.select().from(sessions).where(eq(sessions.id, sessionB!.id));
    expect(sessionBAfter!.revokedAt).toBeNull();
    expect((await agentB.get("/account")).status).toBe(200);
  });

  it("invalidates the old password and all earlier sessions after password reset", async () => {
    const user = await createVerifiedUser("reset-sec@example.com", "OldPassword123!");
    const app = createApp();
    const agent1 = request.agent(app);
    const agent2 = request.agent(app);

    for (const agent of [agent1, agent2]) {
      const csrf = await csrfFrom(agent, "/login");
      expect(
        (
          await agent
            .post("/login")
            .type("form")
            .send({ _csrf: csrf, email: user.email, password: "OldPassword123!" })
        ).status,
      ).toBe(303);
    }

    const mailer = new InMemoryMailer();
    setMailer(mailer);
    await requestPasswordReset(user.email, ctx);
    expect(await resetPassword(mailer.tokenOf("reset"), "NewPassword456!", ctx)).toBe(true);

    await expect(authenticate(user.email, "OldPassword123!", ctx)).rejects.toBeInstanceOf(
      InvalidCredentialsError,
    );
    expect((await agent1.get("/account")).status).toBe(303);
    expect((await agent2.get("/account")).status).toBe(303);
  });

  it("leaves exactly one live session when logging in twice from one browser", async () => {
    const user = await createVerifiedUser("fixation@example.com");
    const agent = request.agent(createApp());

    const csrf1 = await csrfFrom(agent, "/login");
    const first = await agent
      .post("/login")
      .type("form")
      .send({ _csrf: csrf1, email: user.email, password });
    const token1 = cookieValue(first.headers["set-cookie"], sessionCookieName);

    const csrf2 = await csrfFrom(agent, "/login");
    const second = await agent
      .post("/login")
      .type("form")
      .send({ _csrf: csrf2, email: user.email, password });
    const token2 = cookieValue(second.headers["set-cookie"], sessionCookieName);

    expect(token1).toBeTruthy();
    expect(token2).toBeTruthy();
    expect(token2).not.toBe(token1);

    const rows = await db.select().from(sessions).where(eq(sessions.userId, user.id));
    expect(rows).toHaveLength(2);
    const live = rows.filter((r) => r.revokedAt === null);
    expect(live).toHaveLength(1);
    expect(live[0]!.tokenHash).toBe(sha256Hex(token2));
  });

  it("still runs password verification for unknown emails to equalize timing", async () => {
    await expect(authenticate("nobody@example.com", "x", ctx)).rejects.toBeInstanceOf(
      InvalidCredentialsError,
    );
    expect(verifyPassword).toHaveBeenCalledTimes(1);
  });
});
