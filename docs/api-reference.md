# API Reference

Reference of the HTTP endpoints currently implemented by Autharis (`apps/server/src`).

> **Note:** OpenID Connect conformance testing has not been run yet. See [conformance.md](./conformance.md).

## Health and Readiness

| Method | Path      | Description                                                                                                                |
| ------ | --------- | -------------------------------------------------------------------------------------------------------------------------- |
| `GET`  | `/health` | Liveness probe. Returns `200 { "status": "ok", "service": "autharis" }`. Excluded from HTTP access logs.                   |
| `GET`  | `/ready`  | Readiness probe. Checks PostgreSQL connectivity. Returns `200 { "status": "ready" }` or `503 { "status": "unavailable" }`. |

## OpenID Connect & OAuth 2.0 Endpoints

| Method        | Path                                | Auth / Method                                                              | Description                                                                                                                                                                       |
| ------------- | ----------------------------------- | -------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET`         | `/.well-known/openid-configuration` | Public (`Access-Control-Allow-Origin: *`)                                  | OpenID Provider metadata (`max-age=3600`).                                                                                                                                        |
| `GET`         | `/jwks`                             | Public (`Access-Control-Allow-Origin: *`)                                  | Public signing keys in JWKS format (`max-age=300`).                                                                                                                               |
| `GET`         | `/authorize`                        | Browser session (redirects to `/login` if needed)                          | Authorization Code + PKCE (`S256`) endpoint. Returns `code`, `state`, and `iss` (RFC 9207).                                                                                       |
| `POST`        | `/consent`                          | Session cookie + CSRF token                                                | Submits user consent decision (`allow` or `deny`).                                                                                                                                |
| `POST`        | `/token`                            | `client_secret_basic`, `client_secret_post`, or `none`                     | Exchanges `authorization_code` or `refresh_token` (`application/x-www-form-urlencoded`). CORS allowed for registered redirect origins.                                            |
| `GET`, `POST` | `/userinfo`                         | Bearer access token (header or form body, never query)                     | Returns `sub` plus claims permitted by the granted scopes (`openid`, `profile`, `email`). CORS allowed for registered redirect origins.                                           |
| `POST`        | `/revoke`                           | Same client auth methods as `/token`                                       | RFC 7009 revocation for access or refresh tokens. Revoking a refresh token revokes its entire family. Returns `200` with empty body.                                              |
| `GET`, `POST` | `/logout`                           | Optional `id_token_hint`, `client_id`, `post_logout_redirect_uri`, `state` | RP-initiated logout. `GET` renders a CSRF-protected confirmation form when signed in; `POST` clears the session cookie and redirects if `post_logout_redirect_uri` is registered. |

## User Authentication Pages

All `POST` routes require a valid CSRF token issued by the corresponding `GET` form.

| Method        | Path                              | Description                                                                      |
| ------------- | --------------------------------- | -------------------------------------------------------------------------------- |
| `GET`         | `/`                               | Redirects (`303`) to `/account` (logged-out users land on `/login`).             |
| `GET`, `POST` | `/register`                       | Account registration (`email`, optional `displayName`, `password` 12–128 chars). |
| `GET`, `POST` | `/verify-email`                   | Confirms email address from one-time link token.                                 |
| `GET`, `POST` | `/forgot-password`                | Requests a password reset email (uniform response).                              |
| `GET`, `POST` | `/reset-password`                 | Sets a new password from a one-time reset token; revokes sessions and tokens.    |
| `GET`, `POST` | `/login`                          | Signs in and creates a new session cookie. Supports `return_to`.                 |
| `GET`         | `/account`                        | Shows the signed-in user's active sessions.                                      |
| `POST`        | `/account/sessions/:id/revoke`    | Revokes one of the user's sessions.                                              |
| `POST`        | `/account/sessions/revoke-others` | Revokes all sessions except the current one.                                     |

## Admin Dashboard & API

The React admin dashboard is served at `/admin`. All `/admin/api/*` routes require an authenticated administrator session. Write routes additionally require a CSRF token and recent authentication (`requireRecentAuth`).

| Method  | Path                                   | Description                                                                                       |
| ------- | -------------------------------------- | ------------------------------------------------------------------------------------------------- |
| `GET`   | `/admin/api/csrf`                      | Issues a CSRF token for admin API mutations.                                                      |
| `GET`   | `/admin/api/me`                        | Returns the current administrator profile.                                                        |
| `GET`   | `/admin/api/clients`                   | Lists registered OAuth/OIDC clients (cursor-paginated: `limit`, `before`).                        |
| `POST`  | `/admin/api/clients`                   | Registers a client. Returns client record and one-time `clientSecret` (for confidential clients). |
| `GET`   | `/admin/api/clients/:id`               | Gets a client by UUID.                                                                            |
| `PATCH` | `/admin/api/clients/:id`               | Updates client configuration.                                                                     |
| `POST`  | `/admin/api/clients/:id/disable`       | Disables a client.                                                                                |
| `POST`  | `/admin/api/clients/:id/enable`        | Enables a client.                                                                                 |
| `POST`  | `/admin/api/clients/:id/rotate-secret` | Rotates a confidential client's secret with optional `overlapSeconds` (0–604800).                 |
| `GET`   | `/admin/api/users`                     | Lists users (supports `q`, `limit`, `before`).                                                    |
| `POST`  | `/admin/api/users/:id/disable`         | Disables a user and revokes sessions/tokens.                                                      |
| `POST`  | `/admin/api/users/:id/enable`          | Re-enables a user.                                                                                |
| `POST`  | `/admin/api/users/:id/revoke-sessions` | Revokes all sessions, access tokens, and refresh tokens for a user.                               |
| `GET`   | `/admin/api/users/:id/sessions`        | Lists active sessions for a user.                                                                 |
| `GET`   | `/admin/api/audit`                     | Lists audit events (supports `eventType`, `limit`, `before`).                                     |

## Discovery Profile Summary

`/.well-known/openid-configuration` advertises:

- `response_types_supported`: `["code"]`
- `response_modes_supported`: `["query"]`
- `grant_types_supported`: `["authorization_code", "refresh_token"]`
- `scopes_supported`: `["openid", "profile", "email", "offline_access"]`
- `token_endpoint_auth_methods_supported`: `["client_secret_basic", "client_secret_post", "none"]`
- `code_challenge_methods_supported`: `["S256"]`
- `id_token_signing_alg_values_supported`: `["RS256"]`
- `subject_types_supported`: `["public"]`
- `authorization_response_iss_parameter_supported`: `true`
- `request_parameter_supported`: `false`
- `request_uri_parameter_supported`: `false`
- `claims_parameter_supported`: `false`
