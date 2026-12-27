import request from "supertest";
import { describe, expect, it } from "vitest";
import { createApp } from "../../apps/server/src/app.js";

describe("admin dashboard static serving", () => {
  it("serves index.html at /admin and SPA sub-paths", async () => {
    const app = createApp();
    const root = await request(app).get("/admin");
    expect(root.status).toBe(200);
    expect(root.headers["content-type"]).toMatch(/text\/html/i);
    expect(root.text).toContain('<div id="root"></div>');

    const nested = await request(app).get("/admin/clients");
    expect(nested.status).toBe(200);
    expect(nested.headers["content-type"]).toMatch(/text\/html/i);
    expect(nested.text).toContain('<div id="root"></div>');
  });

  it("keeps /admin/api/* routed to the admin API instead of the SPA fallback", async () => {
    const res = await request(createApp()).get("/admin/api/me");
    expect(res.status).toBe(401);
    expect(res.headers["content-type"]).toMatch(/application\/json/i);
    expect(res.body).toEqual({ error: "unauthenticated" });
  });
});
