# Troubleshooting

Common failure symptoms and causes when running, integrating, or deploying Autharis.

## Quick Reference

| Symptom                                     | Cause                                                                                       |
| ------------------------------------------- | ------------------------------------------------------------------------------------------- |
| Error page at `/authorize`                  | `redirect_uri` is not an exact string match for a registered URI                            |
| Redirect error `invalid_request` about PKCE | Client is not sending `code_challenge` with PKCE `S256`                                     |
| Library rejects the issuer                  | `AUTHARIS_ISSUER` differs from the URL the library was given (scheme, port, trailing slash) |
| ID token signature or `kid` errors          | Client cached an old JWKS during rotation                                                   |
| `invalid_client`                            | Wrong auth method for the client's registration, or a secret that was rotated               |
| Browser blocks the callback after login     | A custom reverse proxy strips or rewrites the CSP header                                    |
| Cookie not sent after login                 | Running over plain `http` with `NODE_ENV=production`                                        |
| Rate limit hits everyone at once            | `TRUST_PROXY` not set behind a proxy                                                        |

## Startup & Configuration

### `AUTHARIS_ISSUER` validation error

`AUTHARIS_ISSUER` must be an origin only with no path and no trailing slash (for example `http://localhost:3000` in development or `https://id.example.com` in production). When `NODE_ENV=production`, `https://` is required.

### `TRUST_PROXY=true` rejected at startup

Autharis refuses `TRUST_PROXY=true` because it allows clients to spoof `X-Forwarded-For` and bypass rate limits. Set it to the exact reverse-proxy hop count (for example `TRUST_PROXY=1`).

### Production fails to start without SMTP

`ConsoleMailer` refuses to run in production because it would print one-time verification and password-reset links to logs. Set `SMTP_URL` and `MAIL_FROM`. See [configuration.md](../configuration.md).

### `npm: not found` inside the Docker runtime container

The production Docker image removes `npm`, `npx`, and `corepack` to reduce attack surface. Run compiled scripts with `node dist/...` instead:

```bash
C="docker compose --env-file .env.production -f docker-compose.prod.yml"
$C run --rm autharis node dist/infrastructure/database/migrate-cli.js
$C run --rm autharis node dist/cli/create-admin.js you@example.com
$C run --rm autharis node dist/infrastructure/database/cleanup.js
```

## Authorization, Tokens & CORS

### PKCE errors (`invalid_request` / `invalid_grant`)

- Only `code_challenge_method=S256` is supported (`plain` is rejected).
- Ensure `code_challenge` is `BASE64URL(SHA256(code_verifier))` with no `=` padding.
- Authorization codes are single-use and short-lived (`AUTH_CODE_TTL_SECONDS`, default `60`). Replaying a code revokes tokens already issued from it.

### `invalid_client` at `/token` or `/revoke`

- The auth method (`client_secret_basic`, `client_secret_post`, or `none`) must match the client's registration.
- Do not send both `Authorization: Basic ...` and `client_secret` in the form body.
- Confirm the client is `active` in `/admin` and that its secret was not rotated with `overlapSeconds: 0`.

### CORS error from a browser SPA

Autharis echoes `Access-Control-Allow-Origin` on `/token`, `/revoke`, and `/userinfo` only for origins belonging to an **active** client's registered `redirectUris`. Check scheme, host, and port.

### Refresh token stops working after parallel requests

Refresh tokens rotate strictly on every use. If two requests send the same refresh token concurrently, the second request is treated as replay and revokes the entire family. Serialize refresh requests in your client. See [token-policy.md](../token-policy.md).

### No `refresh_token` returned from `/token`

A refresh token is issued only when all four conditions hold:

1. `refresh_token` is in the client's `grantTypes`.
2. `offline_access` is in the client's `allowedScopes`.
3. `offline_access` was requested in `scope`.
4. The user consented to `offline_access` (when `requireConsent` is enabled).

## Tests & Database

### `Refusing to run tests: database name must end with _test`

`TEST_DATABASE_URL` must point to a dedicated PostgreSQL database whose name ends in `_test` (for example `autharis_test`). The test global setup drops and recreates the `public` and `drizzle` schemas on every run.
