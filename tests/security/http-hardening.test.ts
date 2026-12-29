import request from "supertest";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../../apps/server/src/app.js";
import { env } from "../../apps/server/src/config/env.js";
import { ConsoleMailer } from "../../apps/server/src/infrastructure/mail/mailer.js";
import { clientService } from "../../apps/server/src/modules/clients/client.service.js";
import {
  sessionCookieName,
  sessionCookieOptions,
} from "../../apps/server/src/modules/sessions/session.cookies.js";
import { resetDatabase } from "../helpers/db.js";
import { csrfFrom } from "../helpers/http.js";

const originalTrustProxy = env.TRUST_PROXY;
const originalNodeEnv = env.NODE_ENV;

beforeEach(resetDatabase);

afterEach(() => {
  env.TRUST_PROXY = originalTrustProxy;
  env.NODE_ENV = originalNodeEnv;
  vi.restoreAllMocks();
});

describe("HTTP security headers and cookies", () => {
  it("sets Helmet default security headers", async () => {
    const res = await request(createApp()).get("/health");
    expect(res.headers["x-content-type-options"]).toBe("nosniff");
    expect(res.headers["referrer-policy"]).toBe("no-referrer");
    expect(res.headers["strict-transport-security"]).toMatch(/max-age=\d+/);
    expect(res.headers["x-frame-options"]).toBe("SAMEORIGIN");
    expect(res.headers["x-powered-by"]).toBeUndefined();
  });

  it("sets strict CSP and Cache-Control: no-store on HTML pages", async () => {
    const res = await request(createApp()).get("/login");
    expect(res.status).toBe(200);
    expect(res.headers["cache-control"]).toBe("no-store");
    expect(res.headers["content-security-policy"]).toContain("default-src 'none'");
    expect(res.headers["content-security-policy"]).toContain("frame-ancestors 'none'");
    expect(res.headers["content-security-policy"]).toContain("form-action 'self'");
  });

  it("sets Cache-Control: no-store on /authorize responses", async () => {
    const res = await request(createApp()).get("/authorize");
    expect(res.status).toBe(400);
    expect(res.headers["cache-control"]).toBe("no-store");
  });

  it("uses secure, HttpOnly, SameSite=Lax, Path=/ cookies with no Domain in production options", () => {
    const prod = sessionCookieOptions(true);
    expect(prod.httpOnly).toBe(true);
    expect(prod.secure).toBe(true);
    expect(prod.sameSite).toBe("lax");
    expect(prod.path).toBe("/");
    expect(prod.domain).toBeUndefined();
    expect(sessionCookieName).toBe("autharis_sid");
  });
});

describe("TRUST_PROXY rate limiting", () => {
  it("keys rate limits by X-Forwarded-For client IP when TRUST_PROXY=1", async () => {
    env.TRUST_PROXY = 1;
    const app = createApp({ limits: { tokenIp: 1 } });

    const firstA = await request(app)
      .post("/token")
      .set("X-Forwarded-For", "203.0.113.10")
      .type("form")
      .send({});
    expect(firstA.status).not.toBe(429);

    const secondA = await request(app)
      .post("/token")
      .set("X-Forwarded-For", "203.0.113.10")
      .type("form")
      .send({});
    expect(secondA.status).toBe(429);

    const firstB = await request(app)
      .post("/token")
      .set("X-Forwarded-For", "203.0.113.11")
      .type("form")
      .send({});
    expect(firstB.status).not.toBe(429);
  });

  it("ignores X-Forwarded-For when TRUST_PROXY=false", async () => {
    env.TRUST_PROXY = false;
    const app = createApp({ limits: { tokenIp: 1 } });

    const first = await request(app)
      .post("/token")
      .set("X-Forwarded-For", "203.0.113.10")
      .type("form")
      .send({});
    expect(first.status).not.toBe(429);

    const second = await request(app)
      .post("/token")
      .set("X-Forwarded-For", "203.0.113.11")
      .type("form")
      .send({});
    expect(second.status).toBe(429);
  });

  it("rate limits /authorize, /logout, /account, and /admin SPA routes", async () => {
    const app = createApp({ limits: { authorizeIp: 1, sessionIp: 1, adminIp: 1 } });

    expect((await request(app).get("/authorize")).status).not.toBe(429);
    expect((await request(app).get("/authorize")).status).toBe(429);

    expect((await request(app).get("/logout")).status).not.toBe(429);
    expect((await request(app).get("/logout")).status).toBe(429);

    expect((await request(app).get("/admin")).status).not.toBe(429);
    expect((await request(app).get("/admin")).status).toBe(429);
  });

  it("rate limits POST /login by IP and by email", async () => {
    const ipApp = createApp({ limits: { loginIp: 2, loginEmail: 100 } });
    const ipAgent = request.agent(ipApp);
    const ipCsrf = await csrfFrom(ipAgent, "/login");
    expect(
      (
        await ipAgent
          .post("/login")
          .type("form")
          .send({ _csrf: ipCsrf, email: "a@example.com", password: "wrong-password-123" })
      ).status,
    ).toBe(400);
    expect(
      (
        await ipAgent
          .post("/login")
          .type("form")
          .send({ _csrf: ipCsrf, email: "b@example.com", password: "wrong-password-123" })
      ).status,
    ).toBe(400);
    expect(
      (
        await ipAgent
          .post("/login")
          .type("form")
          .send({ _csrf: ipCsrf, email: "c@example.com", password: "wrong-password-123" })
      ).status,
    ).toBe(429);

    env.TRUST_PROXY = 1;
    const emailApp = createApp({ limits: { loginIp: 100, loginEmail: 2 } });
    const emailAgent = request.agent(emailApp);
    const emailCsrf = await csrfFrom(emailAgent, "/login");
    for (const [index, ip] of ["203.0.113.1", "203.0.113.2"].entries()) {
      const res = await emailAgent
        .post("/login")
        .set("X-Forwarded-For", ip)
        .type("form")
        .send({ _csrf: emailCsrf, email: "target@example.com", password: `wrong-${index}` });
      expect(res.status).toBe(400);
    }
    const blocked = await emailAgent
      .post("/login")
      .set("X-Forwarded-For", "203.0.113.3")
      .type("form")
      .send({ _csrf: emailCsrf, email: "TARGET@example.com", password: "wrong-password-123" });
    expect(blocked.status).toBe(429);

    const otherEmail = await emailAgent
      .post("/login")
      .set("X-Forwarded-For", "203.0.113.4")
      .type("form")
      .send({ _csrf: emailCsrf, email: "other@example.com", password: "wrong-password-123" });
    expect(otherEmail.status).toBe(400);
  });
});

describe("generic 4xx error handling", () => {
  it("returns 4xx with generic body for malformed JSON", async () => {
    const app = createApp();
    for (const path of ["/token", "/register", "/admin/api/clients"]) {
      const res = await request(app)
        .post(path)
        .set("Content-Type", "application/json")
        .send("{bad json");
      expect(res.status).toBe(400);
      expect(res.body).toEqual({ error: "invalid_request" });
    }
  });

  it("returns 413 with generic body for oversized bodies (>32 KB)", async () => {
    const app = createApp();
    const oversized = JSON.stringify({ data: "x".repeat(40_000) });
    for (const path of ["/token", "/register", "/admin/api/clients"]) {
      const res = await request(app)
        .post(path)
        .set("Content-Type", "application/json")
        .send(oversized);
      expect(res.status).toBe(413);
      expect(res.body).toEqual({ error: "invalid_request" });
    }
  });

  it("returns 400 with generic body or safe rejection for invalid percent-encoding", async () => {
    const app = createApp();
    const badPath = "/authorize?client_id=%E0%A4%A";
    const resAuthorize = await request(app).get(badPath);
    expect(resAuthorize.status).toBeGreaterThanOrEqual(400);
    expect(resAuthorize.status).toBeLessThan(500);
    expect(resAuthorize.text).not.toMatch(/stack|URIError|apps\/server/i);

    const { client } = await clientService.register({
      name: "Encoding client",
      type: "public",
      redirectUris: ["https://app.example.com/callback"],
    });
    const resToken = await request(app)
      .post("/token")
      .set("Content-Type", "application/x-www-form-urlencoded")
      .send(`grant_type=authorization_code&client_id=${client.clientId}&code=%E0%A4%A`);
    expect(resToken.status).toBeGreaterThanOrEqual(400);
    expect(resToken.status).toBeLessThan(500);
    expect(resToken.text).not.toMatch(/stack|URIError|apps\/server/i);

    const agent = request.agent(app);
    const csrf = await csrfFrom(agent, "/register");
    const resRegister = await agent
      .post("/register")
      .set("Content-Type", "application/x-www-form-urlencoded")
      .send(`_csrf=${encodeURIComponent(csrf)}&email=%E0%A4%A&password=ValidPassword123!`);
    expect(resRegister.status).toBeGreaterThanOrEqual(400);
    expect(resRegister.status).toBeLessThan(500);
    expect(resRegister.text).not.toMatch(/stack|URIError|apps\/server/i);
  });
});

describe("CSRF Origin check", () => {
  it("allows Origin: null only when Sec-Fetch-Site is same-origin and CSRF token matches", async () => {
    const app = createApp();
    const agent = request.agent(app);
    const csrf = await csrfFrom(agent, "/login");

    const allowed = await agent
      .post("/login")
      .set("Origin", "null")
      .set("Sec-Fetch-Site", "same-origin")
      .type("form")
      .send({ _csrf: csrf });
    expect(allowed.status).toBe(400);

    const missingCsrf = await agent
      .post("/login")
      .set("Origin", "null")
      .set("Sec-Fetch-Site", "same-origin")
      .type("form")
      .send({});
    expect(missingCsrf.status).toBe(403);
  });

  it("rejects Origin: null when Sec-Fetch-Site is cross-site or absent, and rejects foreign origins", async () => {
    const app = createApp();
    const agent = request.agent(app);
    const csrf = await csrfFrom(agent, "/login");

    const crossSite = await agent
      .post("/login")
      .set("Origin", "null")
      .set("Sec-Fetch-Site", "cross-site")
      .type("form")
      .send({ _csrf: csrf });
    expect(crossSite.status).toBe(403);

    const noFetchSite = await agent
      .post("/login")
      .set("Origin", "null")
      .type("form")
      .send({ _csrf: csrf });
    expect(noFetchSite.status).toBe(403);

    const foreignOrigin = await agent
      .post("/login")
      .set("Origin", "https://evil.example")
      .set("Sec-Fetch-Site", "same-origin")
      .type("form")
      .send({ _csrf: csrf });
    expect(foreignOrigin.status).toBe(403);
  });
});

describe("ConsoleMailer production guard", () => {
  it("refuses to log verification, reset, or duplicate emails in production", async () => {
    env.NODE_ENV = "production";
    const spy = vi.spyOn(console, "log").mockImplementation(() => {});
    const mailer = new ConsoleMailer();

    await expect(
      mailer.sendVerification("user@example.com", "https://auth.example/verify?token=secret"),
    ).rejects.toThrow(/production/i);
    await expect(
      mailer.sendPasswordReset("user@example.com", "https://auth.example/reset?token=secret"),
    ).rejects.toThrow(/production/i);
    await expect(mailer.sendAlreadyRegistered("user@example.com")).rejects.toThrow(/production/i);
    expect(spy).not.toHaveBeenCalled();
  });
});
