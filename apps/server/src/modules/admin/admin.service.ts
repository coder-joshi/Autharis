import {
  audit,
  listAuditEvents,
  type AuditContext,
} from "../../infrastructure/logging/audit.service.js";
import { clientService } from "../clients/client.service.js";
import { revokeAllUserAccess } from "../identity/revoke-user-access.js";
import { toSafeUser, userService } from "../identity/user.service.js";
import { sessionService, type SessionRow } from "../sessions/session.service.js";

export class NotFoundError extends Error {}
export class ConflictError extends Error {}

export type AdminActor = AuditContext & { actorUserId: string };

function toSafeSession(session: SessionRow) {
  return {
    id: session.id,
    userId: session.userId,
    authTime: session.authTime,
    lastSeenAt: session.lastSeenAt,
    expiresAt: session.expiresAt,
    ip: session.ip,
    userAgent: session.userAgent,
    createdAt: session.createdAt,
  };
}

export const adminService = {
  async listClients(opts: { limit: number; before?: Date }) {
    return clientService.list(opts.limit, opts.before);
  },

  async getClient(clientRef: string) {
    const client = await clientService.findByIdWithUris(clientRef);
    if (!client) throw new NotFoundError();
    return client;
  },

  async createClient(raw: unknown, actor: AdminActor) {
    const { client, clientSecret } = await clientService.register(raw);
    await audit("admin.client_created", actor, {
      subjectType: "client",
      subjectId: client.clientId,
      metadata: { clientId: client.clientId },
    });
    return { client, ...(clientSecret ? { clientSecret } : {}) };
  },

  async updateClient(clientRef: string, patch: Record<string, unknown>, actor: AdminActor) {
    const updated = await clientService.update(clientRef, patch);
    if (!updated) throw new NotFoundError();
    await audit("admin.client_updated", actor, {
      subjectType: "client",
      subjectId: updated.clientId,
      metadata: { clientId: updated.clientId },
    });
    return updated;
  },

  async setClientStatus(clientRef: string, status: "active" | "disabled", actor: AdminActor) {
    const existing = await clientService.findByIdWithUris(clientRef);
    if (!existing) throw new NotFoundError();
    if (status === "disabled") {
      await clientService.disable(clientRef);
    } else {
      await clientService.enable(clientRef);
    }
    await audit(status === "disabled" ? "admin.client_disabled" : "admin.client_enabled", actor, {
      subjectType: "client",
      subjectId: existing.clientId,
      metadata: { clientId: existing.clientId },
    });
  },

  async rotateClientSecret(clientRef: string, overlapSeconds: number, actor: AdminActor) {
    const existing = await clientService.findByIdWithUris(clientRef);
    if (!existing) throw new NotFoundError();
    if (existing.type !== "confidential") {
      throw new ConflictError("public clients do not have secrets");
    }
    const clientSecret = await clientService.rotateSecret(clientRef, overlapSeconds);
    await audit("admin.client_secret_rotated", actor, {
      subjectType: "client",
      subjectId: existing.clientId,
      metadata: { clientId: existing.clientId },
    });
    return { clientSecret };
  },

  async listUsers(opts: { limit: number; before?: Date; q?: string }) {
    const rows = await userService.list(opts);
    return rows.map(toSafeUser);
  },

  async disableUser(targetId: string, actor: AdminActor) {
    if (targetId === actor.actorUserId) {
      throw new ConflictError("you cannot disable your own account");
    }
    const target = await userService.findById(targetId);
    if (!target) throw new NotFoundError();
    if (target.role === "admin" && target.status === "active") {
      const n = await userService.countActiveAdmins();
      if (n <= 1) {
        throw new ConflictError("the last active administrator cannot be disabled");
      }
    }
    await userService.disable(targetId); // also revokes sessions and tokens
    await audit("admin.user_disabled", actor, { subjectType: "user", subjectId: targetId });
  },

  async enableUser(targetId: string, actor: AdminActor) {
    const target = await userService.findById(targetId);
    if (!target) throw new NotFoundError();
    await userService.enable(targetId);
    await audit("admin.user_enabled", actor, { subjectType: "user", subjectId: targetId });
  },

  async revokeUserAccess(targetId: string, actor: AdminActor) {
    if (!(await userService.findById(targetId))) throw new NotFoundError();
    await revokeAllUserAccess(targetId);
    await audit("admin.user_access_revoked", actor, { subjectType: "user", subjectId: targetId });
  },

  async listUserSessions(targetId: string) {
    if (!(await userService.findById(targetId))) throw new NotFoundError();
    const rows = await sessionService.listActiveForUser(targetId);
    return rows.map(toSafeSession);
  },

  async listAudit(opts: { limit: number; before?: Date; eventType?: string }) {
    return listAuditEvents(opts);
  },
};
