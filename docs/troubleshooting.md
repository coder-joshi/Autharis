# Troubleshooting

Common issues when developing, integrating, or deploying Autharis.

## Startup & Configuration

### `AUTHARIS_ISSUER` validation error

`AUTHARIS_ISSUER` must be an origin only with no path and no trailing slash (for example `http://localhost:3000` in development or `https://id.example.com` in production). When `NODE_ENV=production`, `https://` is required.

### `TRUST_PROXY=true` rejected at startup

Autharis refuses `TRUST_PROXY=true` because it allows clients to spoof `X-Forwarded-For` and bypass rate limits. Set it to the exact reverse-proxy hop count (for example `TRUST_PROXY=1`).

### Production fails to start without SMTP

`ConsoleMailer` refuses to run in production because it would print one-time verification and password-reset links to logs. Set `SMTP_URL` and `MAIL_FROM`. See [configuration.md](./configuration.md).

### `npm: not found` inside the Docker runtime container

The production Docker image removes `npm`, `npx`, and `corepack` to reduce attack surface. Run compiled scripts with `node dist/...` instead:

```bash
C="docker compose --env-file .env.production -f docker-compose.prod.yml"
$C run --rm autharis node dist/infrastructure/database/migrate-cli.js
$C run --rm autharis node dist/cli/create-admin.js you@example.com
$C run --rm autharis node dist/infrastructure/database/cleanup.js
```

## Authorization & Login Flow

### Cookies not sent / login loops locally

In production (`NODE_ENV=production`), session cookies use the `__Host-` prefix and require `Secure` (HTTPS). For local HTTP development, set `NODE_ENV=development` and use `http://localhost:3000`.

### `invalid_client` at `/token` or `/revoke`

- The client authentication method used must match the client's registered `tokenEndpointAuthMethod` (`client_secret_basic`, `client_secret_post`, or `none`).
- Never mix `Authorization: Basic ...` with `client_secret` in the form body.
- Confirm the client is `active` (not `disabled`) in `/admin`.

### `redirect_uri` rejected

- Redirect URIs are matched **exactly** against the client's registered list.
- Non-loopback URIs must use `https://`. `http://` is permitted only for `localhost`, `127.0.0.1`, and `[::1]`.
- Fragments (`#`), wildcards (`*`), and embedded credentials are rejected.

### PKCE errors (`invalid_request` / `invalid_grant`)

- Only `code_challenge_method=S256` is supported (`plain` is rejected).
- Ensure `code_challenge` is `BASE64URL(SHA256(code_verifier))` with no `=` padding.
- Authorization codes are single-use and short-lived (`AUTH_CODE_TTL_SECONDS`, default `60`). Replaying a code revokes tokens already issued from it.

### CORS error from a browser SPA

Autharis sets `Access-Control-Allow-Origin` on `/token`, `/revoke`, and `/userinfo` only for origins belonging to an **active** client's registered `redirectUris`. Check that the SPA's exact origin (scheme, host, port) matches a registered redirect URI.

## Tokens & Sessions

### Refresh token stops working after parallel requests

Refresh tokens rotate strictly on every use. If two requests send the same refresh token concurrently, the second request is treated as replay/theft and revokes the entire token family. Serialize refresh requests in your client. See [token-policy.md](./token-policy.md).

### No `refresh_token` returned from `/token`

A refresh token is only issued when **all** of the following are true:

1. The client has `refresh_token` in `grantTypes`.
2. The client has `offline_access` in `allowedScopes`.
3. The authorization request included `offline_access` in `scope`.
4. The user consented to `offline_access` (when `requireConsent` is enabled).

## Tests & Database

### `Refusing to run tests: database name must end with _test`

`TEST_DATABASE_URL` must point to a dedicated PostgreSQL database whose name ends with `_test` (for example `autharis_test`). The test global setup drops and recreates the `public` and `drizzle` schemas on every run.
