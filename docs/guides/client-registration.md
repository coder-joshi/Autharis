# Client Registration

Register applications in the Autharis admin dashboard (`/admin` → **Clients**). Autharis does not support dynamic client registration.

## Client Types

| Field                     | Confidential (web backend)                              | Public (SPA / native app)                          |
| ------------------------- | ------------------------------------------------------- | -------------------------------------------------- |
| `type`                    | `confidential`                                          | `public`                                           |
| `tokenEndpointAuthMethod` | `client_secret_basic` (default) or `client_secret_post` | `none` (enforced by Zod and DB `CHECK` constraint) |
| `requirePkce`             | `true` (default; keep `true` in production)             | `true` (enforced by Zod and DB `CHECK` constraint) |
| Client secret             | 32 random bytes, SHA-256 stored, shown **once**         | None                                               |

## Redirect URIs & Post-Logout Redirect URIs

- Must be absolute URIs, maximum 2000 characters, up to 10 URIs per list.
- Must use `https://` (`http://` is allowed only for `localhost`, `127.0.0.1`, and `[::1]`).
- No fragments (`#`), no wildcards (`*`), no embedded credentials (`user:pass@host`).
- Compared at runtime by **exact string match** (scheme, host, port, path, trailing slash, and case must match byte for byte).
- Registering a redirect URI also adds its origin to CORS allow-listing on `/token`, `/revoke`, and `/userinfo` while the client is `active`.

## Grant Types & Scopes

- Supported `grantTypes`: `authorization_code` (required), `refresh_token`.
- Supported `allowedScopes`: `openid` (required), `profile`, `email`, `offline_access`.
- `offline_access` requires `refresh_token` to be included in `grantTypes`.
- Unknown scopes requested at `/authorize` are ignored; only the intersection of requested, allowed, and supported scopes is granted.

## Consent

When `requireConsent` is `true` (default), users see a consent prompt listing the requested scopes. Consent is stored per user and client. Requesting a new scope (such as `offline_access` when only `openid profile email` was previously granted) triggers the consent page again.

## Rotating Client Secrets

For confidential clients, use **Rotate secret** in `/admin` (or `POST /admin/api/clients/:id/rotate-secret`):

- Pass `overlapSeconds` (0 to 604800 / 7 days) to keep the old secret valid during deployment rollouts.
- `overlapSeconds: 0` invalidates old secrets immediately.
- The new plaintext secret is returned once; Autharis stores only the SHA-256 hash.

## Disabling a Client

Disabling a client immediately blocks:

- New authorization requests at `/authorize` (fatal 400 error, no redirect).
- Token exchanges and refreshes at `/token` (`401 invalid_client`).
- Token revocation auth at `/revoke` (`401 invalid_client`).
- UserInfo requests with that client's access tokens (`401 invalid_token`).
- CORS responses for that client's origins (unless another active client shares the origin).

## Related Guides

- [quick-start.md](./quick-start.md)
- [first-oidc-client.md](./first-oidc-client.md)
- [api-reference.md](../api-reference.md)
