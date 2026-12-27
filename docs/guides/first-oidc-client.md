# Your First OIDC Client

Autharis implements OpenID Connect using the **Authorization Code Flow with PKCE (`S256`)**. Always use a standard OIDC client library rather than writing your own token-validation code.

> **Note:** OpenID Connect conformance testing has **not yet been run**. See [conformance.md](../conformance.md).

## 1. Prerequisites

- Autharis running (see [quick-start.md](./quick-start.md)).
- A verified user account (in local dev without `SMTP_URL`, verification links are printed to stdout by `ConsoleMailer`).
- A client registered in `/admin` (see [client-registration.md](./client-registration.md)).

## 2. Configure Your Client Library

Point your library at the exact `AUTHARIS_ISSUER` origin (no trailing slash):

- Discovery URL: `<AUTHARIS_ISSUER>/.well-known/openid-configuration`
- Flow: Authorization Code (`response_type=code`)
- PKCE: `S256` (`plain` is rejected)
- Scopes: `openid profile email` (add `offline_access` only if allowed and needed)
- Exact `redirect_uri` matching what you registered in `/admin`

`/.well-known/openid-configuration` publishes:

- `issuer`
- `authorization_endpoint` (`/authorize`)
- `token_endpoint` (`/token`)
- `jwks_uri` (`/jwks`)
- `userinfo_endpoint` (`/userinfo`)
- `revocation_endpoint` (`/revoke`)
- `end_session_endpoint` (`/logout`)

## 3. Protocol Flow Summary

1. **Authorize (`GET /authorize`)** — Library generates per-request `state`, `nonce`, and PKCE `code_verifier`/`code_challenge` (`S256`), then redirects the browser to `authorization_endpoint`.
2. **Callback** — Autharis redirects back with `code`, `state`, and `iss` (RFC 9207). Verify `iss` and `state`.
3. **Token exchange (`POST /token`)** — Send `application/x-www-form-urlencoded` with `grant_type=authorization_code`, `code`, `redirect_uri`, and `code_verifier`, authenticated using the client's registered method (`client_secret_basic`, `client_secret_post`, or `none`).
4. **Verify ID token** — Library verifies the `RS256` signature against `/jwks`, plus `iss`, `aud`, `exp`, and `nonce`.
5. **Call UserInfo (`GET`/`POST /userinfo`)** — Send `Authorization: Bearer <access_token>` (never in the query string).
6. **Refresh, revoke, sign out** —
   - Refresh with `grant_type=refresh_token` only when `offline_access` was granted. Refresh tokens rotate on every use; reusing a rotated token revokes the whole family.
   - Revoke access or refresh tokens via `POST /revoke` with the same client authentication as `/token`.
   - Sign out via `end_session_endpoint` (`/logout`) with optional `id_token_hint`, `client_id`, `post_logout_redirect_uri`, and `state`. Logout ends the Autharis session only; offline refresh tokens survive by design.

## 4. Token & Session Lifetimes

See [token-policy.md](../token-policy.md) for defaults and env vars:

- Authorization code: `60s` (`AUTH_CODE_TTL_SECONDS`)
- Access token: `10m`, opaque (`ACCESS_TOKEN_TTL_SECONDS`)
- ID token: `10m`, `RS256` JWT (`ID_TOKEN_TTL_SECONDS`)
- Refresh token: `14d` sliding (`REFRESH_TOKEN_TTL_SECONDS`), `30d` family absolute (`REFRESH_ABSOLUTE_TTL_SECONDS`)
- Session: `2h` idle (`SESSION_IDLE_TTL_SECONDS`), `12h` absolute (`SESSION_ABSOLUTE_TTL_SECONDS`)

## 5. Reference Example

See [examples/express-client/](../../examples/express-client/) for a server-side client using `express`, `express-session`, and `openid-client` (no custom token validation).

## Related Guides

- [client-registration.md](./client-registration.md)
- [troubleshooting.md](./troubleshooting.md)
- [api-reference.md](../api-reference.md)
