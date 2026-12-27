# Developer Integration Guide

This guide walks through integrating an application with Autharis using OpenID Connect (Authorization Code Flow with PKCE `S256`).

> **Note:** OpenID Connect conformance testing has not been run yet. See [conformance.md](./conformance.md).

## 1. Prerequisites

- A running Autharis instance (local development or deployed via [deployment.md](./deployment.md)).
- An administrator account created via:
  - Local dev: `npm run admin:create -- you@example.com`
  - Docker runtime image (no `npm`/`npx`/`corepack`): `docker compose --env-file .env.production -f docker-compose.prod.yml run --rm autharis node dist/cli/create-admin.js you@example.com`
- A verified user account to sign in with (in development, verification links are logged to stdout by `ConsoleMailer` when `SMTP_URL` is unset).

## 2. Register a Client

Sign in at `<AUTHARIS_ISSUER>/admin` and register a client in **Clients**:

### Confidential web app (has a backend)

- **Type:** `confidential`
- **Token endpoint auth method:** `client_secret_basic` (recommended) or `client_secret_post`
- **Redirect URIs:** exact callback URL, e.g. `http://localhost:4000/callback` (HTTPS required for non-loopback hosts; no fragments or wildcards)
- **Post-logout redirect URIs:** optional, e.g. `http://localhost:4000/`
- **Grant types:** `authorization_code` (add `refresh_token` if you need offline access)
- **Allowed scopes:** `openid`, `profile`, `email` (add `offline_access` only with `refresh_token`)
- **Require PKCE:** `true` (default)

Save the generated `clientId` and one-time `clientSecret`. Autharis stores only the SHA-256 hash of the secret.

### Public client (SPA / native app)

- **Type:** `public`
- **Token endpoint auth method:** `none`
- **Redirect URIs:** exact origin + callback path, e.g. `http://localhost:5173/callback` (Autharis enables CORS on `/token`, `/revoke`, and `/userinfo` for origins of active clients' registered redirect URIs)
- **Grant types:** `authorization_code`
- **Allowed scopes:** `openid`, `profile`, `email`
- **Require PKCE:** `true` (enforced for all public clients)

## 3. Discover Endpoints

Fetch `<AUTHARIS_ISSUER>/.well-known/openid-configuration` instead of hardcoding URLs. Important fields:

- `issuer`
- `authorization_endpoint` (`/authorize`)
- `token_endpoint` (`/token`)
- `jwks_uri` (`/jwks`)
- `userinfo_endpoint` (`/userinfo`)
- `revocation_endpoint` (`/revoke`)
- `end_session_endpoint` (`/logout`)

## 4. Start the Authorization Request

Generate per-request cryptographic values and store them in the user's session (confidential app) or `sessionStorage` (SPA):

- `state` — random string to prevent CSRF
- `nonce` — random string bound to the returned ID token
- `code_verifier` — random 32-byte base64url string
- `code_challenge` — `BASE64URL(SHA256(code_verifier))`

Redirect the browser to `authorization_endpoint` with query parameters:

- `response_type=code`
- `client_id=<clientId>`
- `redirect_uri=<exact registered redirect URI>`
- `scope=openid profile email` (add `offline_access` if allowed and needed)
- `state=<state>`
- `nonce=<nonce>`
- `code_challenge=<code_challenge>`
- `code_challenge_method=S256`

## 5. Handle the Callback

On your redirect URI:

1. Check for `error` and `error_description` in the query string.
2. Verify `iss` (when present) matches your configured `AUTHARIS_ISSUER` (RFC 9207).
3. Verify `state` matches the value stored before redirecting (constant-time comparison on backends).
4. Read `code` and immediately clear the stored `state`, `nonce`, and `code_verifier`.

## 6. Exchange the Code for Tokens

Send `POST <token_endpoint>` with `Content-Type: application/x-www-form-urlencoded`:

- `grant_type=authorization_code`
- `code=<code>`
- `redirect_uri=<same redirect_uri>`
- `code_verifier=<code_verifier>`

Authenticate the client according to its configured `tokenEndpointAuthMethod`:

- `client_secret_basic`: HTTP `Authorization: Basic base64(encodeURIComponent(client_id):encodeURIComponent(client_secret))`
- `client_secret_post`: include `client_id` and `client_secret` in the form body
- `none`: include `client_id` in the form body (no secret)

The response JSON contains `access_token`, `token_type` (`Bearer`), `expires_in`, `scope`, `id_token`, and (when `offline_access` was granted) `refresh_token`.

## 7. Verify the ID Token

Always verify the returned `id_token` before trusting its claims:

1. Fetch public keys from `jwks_uri` (`/jwks`) and match the token header `kid`.
2. Verify `alg` is `RS256` and the signature is valid.
3. Verify `iss` equals `AUTHARIS_ISSUER`.
4. Verify `aud` equals your `client_id`.
5. Verify `exp` is in the future (allow small clock skew).
6. Verify `nonce` equals the value stored before redirecting.
7. Optionally verify `at_hash` (left half of SHA-256 of `access_token`, base64url-encoded).

See [examples/confidential-client/](../examples/confidential-client/README.md) and [examples/public-spa/](../examples/public-spa/README.md) for working zero-dependency implementations.

## 8. Call UserInfo

Send `GET <userinfo_endpoint>` with `Authorization: Bearer <access_token>`. Never pass access tokens in query strings.

## 9. Refresh, Revoke, and Sign Out

- **Refresh (`offline_access`):** `POST /token` with `grant_type=refresh_token` and `refresh_token=<token>`. Refresh tokens rotate on every use; reusing a rotated token revokes the entire token family. Avoid concurrent refresh requests for the same token. See [token-policy.md](./token-policy.md).
- **Revoke:** `POST /revoke` with `token=<access_or_refresh_token>` and the same client authentication as `/token`.
- **Sign out:** Redirect the browser to `<end_session_endpoint>` with optional `id_token_hint`, `client_id`, `post_logout_redirect_uri`, and `state`. Note that logout ends the Autharis session only; offline refresh tokens remain valid until revoked or expired.
