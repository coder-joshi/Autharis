import type { UserRow } from "../identity/user.repository.js";

/** Scope to claims mapping (OIDC Core 5.4). `sub` is added by the caller. */
export function claimsForScopes(user: UserRow, scopes: string[]): Record<string, unknown> {
  const claims: Record<string, unknown> = {};
  if (scopes.includes("profile")) {
    if (user.displayName) claims.name = user.displayName;
    claims.updated_at = Math.floor(user.updatedAt.getTime() / 1000);
  }
  if (scopes.includes("email")) {
    claims.email = user.email;
    claims.email_verified = user.emailVerifiedAt !== null;
  }
  return claims;
}
