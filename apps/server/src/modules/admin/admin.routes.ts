import { Router, type ErrorRequestHandler, type Request } from "express";
import { z, ZodError } from "zod";
import { requestContext } from "../../infrastructure/logging/audit.service.js";
import type { Limiters } from "../../infrastructure/rate-limiting/rate-limit.middleware.js";
import { issueCsrfToken, verifyCsrf } from "../../middleware/csrf.js";
import { toSafeUser } from "../identity/user.service.js";
import { requireAdmin, requireRecentAuth } from "./admin.middleware.js";
import { adminService, ConflictError, NotFoundError } from "./admin.service.js";

const uuidSchema = z.uuid();

const beforeDateSchema = z.iso.datetime({ offset: true }).transform((v) => new Date(v));

const pageQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(25),
  before: beforeDateSchema.optional(),
});

const usersQuerySchema = pageQuerySchema.extend({
  q: z.string().trim().min(1).max(254).optional(),
});

const auditQuerySchema = pageQuerySchema.extend({
  eventType: z.string().trim().min(1).max(120).optional(),
});

const rotateSecretSchema = z.object({
  overlapSeconds: z.coerce
    .number()
    .int()
    .min(0)
    .max(7 * 24 * 3600)
    .default(0),
});

const patchBodySchema = z.record(z.string(), z.unknown());

function actorFrom(req: Request) {
  return { ...requestContext(req), actorUserId: req.auth!.user.id };
}

const adminErrorHandler: ErrorRequestHandler = (err, _req, res, next) => {
  if (err instanceof ZodError) {
    res.status(400).json({ error: "invalid_request", issues: err.issues });
    return;
  }
  if (err instanceof NotFoundError) {
    res.status(404).json({ error: "not_found" });
    return;
  }
  if (err instanceof ConflictError) {
    res.status(409).json({ error: "conflict", message: err.message });
    return;
  }
  next(err);
};

export function createAdminRouter(limiters: Limiters): Router {
  const r = Router();
  const write = [limiters.adminWrite, verifyCsrf, requireRecentAuth()];

  r.use("/admin/api", limiters.adminIp, requireAdmin);

  r.get("/admin/api/csrf", (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    res.json({ token: issueCsrfToken(req, res) });
  });

  r.get("/admin/api/me", (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    res.json({ user: toSafeUser(req.auth!.user) });
  });

  r.get("/admin/api/clients", async (req, res) => {
    const query = pageQuerySchema.parse(req.query);
    const clients = await adminService.listClients(query);
    res.setHeader("Cache-Control", "no-store");
    res.json({ clients });
  });

  r.post("/admin/api/clients", ...write, async (req, res) => {
    const result = await adminService.createClient(req.body ?? {}, actorFrom(req));
    res.setHeader("Cache-Control", "no-store");
    res.status(201).json(result);
  });

  r.get("/admin/api/clients/:id", async (req, res) => {
    const id = uuidSchema.parse(req.params.id);
    const client = await adminService.getClient(id);
    res.setHeader("Cache-Control", "no-store");
    res.json({ client });
  });

  r.patch("/admin/api/clients/:id", ...write, async (req, res) => {
    const id = uuidSchema.parse(req.params.id);
    const patch = patchBodySchema.parse(req.body ?? {});
    const client = await adminService.updateClient(id, patch, actorFrom(req));
    res.setHeader("Cache-Control", "no-store");
    res.json({ client });
  });

  r.post("/admin/api/clients/:id/disable", ...write, async (req, res) => {
    const id = uuidSchema.parse(req.params.id);
    await adminService.setClientStatus(id, "disabled", actorFrom(req));
    res.setHeader("Cache-Control", "no-store");
    res.json({ status: "disabled" });
  });

  r.post("/admin/api/clients/:id/enable", ...write, async (req, res) => {
    const id = uuidSchema.parse(req.params.id);
    await adminService.setClientStatus(id, "active", actorFrom(req));
    res.setHeader("Cache-Control", "no-store");
    res.json({ status: "active" });
  });

  r.post("/admin/api/clients/:id/rotate-secret", ...write, async (req, res) => {
    const id = uuidSchema.parse(req.params.id);
    const { overlapSeconds } = rotateSecretSchema.parse(req.body ?? {});
    const result = await adminService.rotateClientSecret(id, overlapSeconds, actorFrom(req));
    res.setHeader("Cache-Control", "no-store");
    res.json(result);
  });

  r.get("/admin/api/users", async (req, res) => {
    const query = usersQuerySchema.parse(req.query);
    const users = await adminService.listUsers(query);
    res.setHeader("Cache-Control", "no-store");
    res.json({ users });
  });

  r.post("/admin/api/users/:id/disable", ...write, async (req, res) => {
    const id = uuidSchema.parse(req.params.id);
    await adminService.disableUser(id, actorFrom(req));
    res.setHeader("Cache-Control", "no-store");
    res.json({ status: "disabled" });
  });

  r.post("/admin/api/users/:id/enable", ...write, async (req, res) => {
    const id = uuidSchema.parse(req.params.id);
    await adminService.enableUser(id, actorFrom(req));
    res.setHeader("Cache-Control", "no-store");
    res.json({ status: "active" });
  });

  r.post("/admin/api/users/:id/revoke-sessions", ...write, async (req, res) => {
    const id = uuidSchema.parse(req.params.id);
    await adminService.revokeUserAccess(id, actorFrom(req));
    res.setHeader("Cache-Control", "no-store");
    res.json({ revoked: true });
  });

  r.get("/admin/api/users/:id/sessions", async (req, res) => {
    const id = uuidSchema.parse(req.params.id);
    const sessions = await adminService.listUserSessions(id);
    res.setHeader("Cache-Control", "no-store");
    res.json({ sessions });
  });

  r.get("/admin/api/audit", async (req, res) => {
    const query = auditQuerySchema.parse(req.query);
    const events = await adminService.listAudit(query);
    res.setHeader("Cache-Control", "no-store");
    res.json({ events });
  });

  r.use("/admin/api", adminErrorHandler);
  return r;
}
