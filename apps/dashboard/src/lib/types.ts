export interface SafeUser {
  id: string;
  email: string;
  emailVerified: boolean;
  displayName: string | null;
  status: "active" | "disabled";
  role: "user" | "admin";
  createdAt: string;
}

export interface ClientSummary {
  id: string;
  clientId: string;
  name: string;
  type: "public" | "confidential";
  status: "active" | "disabled";
  tokenEndpointAuthMethod: "none" | "client_secret_basic" | "client_secret_post";
  grantTypes: string[];
  allowedScopes: string[];
  requirePkce: boolean;
  requireConsent: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface ClientWithUris extends ClientSummary {
  redirectUris: string[];
  postLogoutRedirectUris: string[];
}

export interface SafeSession {
  id: string;
  userId: string;
  authTime: string;
  lastSeenAt: string;
  expiresAt: string;
  ip: string | null;
  userAgent: string | null;
  createdAt: string;
}

export interface AuditEvent {
  id: string;
  createdAt: string;
  eventType: string;
  actorUserId: string | null;
  subjectType: string | null;
  subjectId: string | null;
  ip: string | null;
  userAgent: string | null;
  metadata: Record<string, unknown>;
}

export interface ZodIssueLike {
  path: Array<string | number>;
  message: string;
  code?: string;
}

export interface DiscoveryDocument {
  issuer: string;
  authorization_endpoint: string;
  token_endpoint: string;
  jwks_uri: string;
  userinfo_endpoint?: string;
  revocation_endpoint?: string;
  end_session_endpoint?: string;
  response_types_supported: string[];
  grant_types_supported: string[];
  scopes_supported: string[];
  token_endpoint_auth_methods_supported: string[];
  code_challenge_methods_supported: string[];
  id_token_signing_alg_values_supported: string[];
  authorization_response_iss_parameter_supported?: boolean;
}
