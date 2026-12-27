import type {
  AuditEvent,
  ClientSummary,
  ClientWithUris,
  DiscoveryDocument,
  SafeSession,
  SafeUser,
  ZodIssueLike,
} from "./types.ts";

export const LOGIN_REDIRECT = "/login?return_to=%2Fadmin";

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly issues: ZodIssueLike[];

  constructor(status: number, code: string, message: string, issues: ZodIssueLike[] = []) {
    super(message);
    this.status = status;
    this.code = code;
    this.issues = issues;
  }
}

let cachedCsrfToken: string | null = null;

export function redirectToLogin(): void {
  window.location.assign(LOGIN_REDIRECT);
}

export async function fetchCsrfToken(forceRefresh = false): Promise<string> {
  if (cachedCsrfToken && !forceRefresh) return cachedCsrfToken;
  const res = await fetch("/admin/api/csrf", {
    method: "GET",
    credentials: "same-origin",
  });
  if (!res.ok) {
    throw await parseError(res);
  }
  const data = (await res.json()) as { token: string };
  cachedCsrfToken = data.token;
  return data.token;
}

async function parseError(res: Response): Promise<ApiError> {
  const contentType = res.headers.get("content-type") ?? "";
  if (contentType.includes("application/json")) {
    const body = (await res.json().catch(() => ({}))) as {
      error?: string;
      message?: string;
      issues?: ZodIssueLike[];
    };
    return new ApiError(
      res.status,
      body.error ?? "request_failed",
      body.message ?? body.error ?? `Request failed (${res.status})`,
      Array.isArray(body.issues) ? body.issues : [],
    );
  }
  const text = await res.text().catch(() => "");
  return new ApiError(res.status, "request_failed", text || `Request failed (${res.status})`);
}

async function request<T>(
  path: string,
  options: RequestInit & { isWrite?: boolean } = {},
): Promise<T> {
  const { isWrite = false, headers: rawHeaders, ...rest } = options;

  const doFetch = async (csrfToken: string | null) => {
    const headers = new Headers(rawHeaders);
    if (rest.body && !headers.has("Content-Type")) {
      headers.set("Content-Type", "application/json");
    }
    if (isWrite && csrfToken) {
      headers.set("X-CSRF-Token", csrfToken);
    }
    return fetch(path, {
      ...rest,
      headers,
      credentials: "same-origin",
    });
  };

  let res = await doFetch(isWrite ? await fetchCsrfToken() : null);

  if (isWrite && res.status === 403) {
    const cloned = res.clone();
    const contentType = cloned.headers.get("content-type") ?? "";
    const text = contentType.includes("application/json") ? "" : await cloned.text();
    if (text.toLowerCase().includes("csrf")) {
      const fresh = await fetchCsrfToken(true);
      res = await doFetch(fresh);
    }
  }

  if (!res.ok) {
    const err = await parseError(res);
    if (err.status === 403 && err.code === "reauthentication_required") {
      redirectToLogin();
    }
    throw err;
  }

  return (await res.json()) as T;
}

export interface ClientFormPayload {
  name: string;
  type: "public" | "confidential";
  tokenEndpointAuthMethod?: "none" | "client_secret_basic" | "client_secret_post";
  redirectUris: string[];
  postLogoutRedirectUris: string[];
  grantTypes: string[];
  allowedScopes: string[];
  requirePkce: boolean;
  requireConsent: boolean;
}

export const api = {
  me: () => request<{ user: SafeUser }>("/admin/api/me"),

  listClients: (limit = 50, before?: string) => {
    const qs = new URLSearchParams({ limit: String(limit) });
    if (before) qs.set("before", before);
    return request<{ clients: ClientSummary[] }>(`/admin/api/clients?${qs.toString()}`);
  },

  getClient: (id: string) => request<{ client: ClientWithUris }>(`/admin/api/clients/${id}`),

  createClient: (payload: ClientFormPayload) =>
    request<{ client: ClientSummary; clientSecret?: string }>("/admin/api/clients", {
      method: "POST",
      body: JSON.stringify(payload),
      isWrite: true,
    }),

  updateClient: (id: string, payload: Partial<Omit<ClientFormPayload, "type">>) =>
    request<{ client: ClientWithUris }>(`/admin/api/clients/${id}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
      isWrite: true,
    }),

  disableClient: (id: string) =>
    request<{ status: "disabled" }>(`/admin/api/clients/${id}/disable`, {
      method: "POST",
      isWrite: true,
    }),

  enableClient: (id: string) =>
    request<{ status: "active" }>(`/admin/api/clients/${id}/enable`, {
      method: "POST",
      isWrite: true,
    }),

  rotateClientSecret: (id: string, overlapSeconds: number) =>
    request<{ clientSecret: string }>(`/admin/api/clients/${id}/rotate-secret`, {
      method: "POST",
      body: JSON.stringify({ overlapSeconds }),
      isWrite: true,
    }),

  listUsers: (params: { limit?: number; before?: string; q?: string } = {}) => {
    const qs = new URLSearchParams({ limit: String(params.limit ?? 50) });
    if (params.before) qs.set("before", params.before);
    if (params.q) qs.set("q", params.q);
    return request<{ users: SafeUser[] }>(`/admin/api/users?${qs.toString()}`);
  },

  disableUser: (id: string) =>
    request<{ status: "disabled" }>(`/admin/api/users/${id}/disable`, {
      method: "POST",
      isWrite: true,
    }),

  enableUser: (id: string) =>
    request<{ status: "active" }>(`/admin/api/users/${id}/enable`, {
      method: "POST",
      isWrite: true,
    }),

  revokeUserSessions: (id: string) =>
    request<{ revoked: true }>(`/admin/api/users/${id}/revoke-sessions`, {
      method: "POST",
      isWrite: true,
    }),

  listUserSessions: (id: string) =>
    request<{ sessions: SafeSession[] }>(`/admin/api/users/${id}/sessions`),

  listAudit: (params: { limit?: number; before?: string; eventType?: string } = {}) => {
    const qs = new URLSearchParams({ limit: String(params.limit ?? 50) });
    if (params.before) qs.set("before", params.before);
    if (params.eventType) qs.set("eventType", params.eventType);
    return request<{ events: AuditEvent[] }>(`/admin/api/audit?${qs.toString()}`);
  },

  getDiscovery: async (): Promise<DiscoveryDocument> => {
    const res = await fetch("/.well-known/openid-configuration", {
      method: "GET",
      credentials: "same-origin",
    });
    if (!res.ok) throw await parseError(res);
    return (await res.json()) as DiscoveryDocument;
  },
};
