# Operations

## Migrations

Migrations are forward-only SQL files in `drizzle/`. Apply them explicitly (never use automatic schema sync):

```bash
C="docker compose --env-file .env.production -f docker-compose.prod.yml"
$C run --rm autharis node dist/infrastructure/database/migrate-cli.js
```

Prefer expand-then-contract migrations so the previous image remains compatible with the new schema during upgrades or rollbacks.

## Administrator bootstrap

Create or promote an administrator using the CLI (there is no API or signup path to the `admin` role):

```bash
C="docker compose --env-file .env.production -f docker-compose.prod.yml"
$C run --rm autharis node dist/cli/create-admin.js you@example.com
```

Treat the printed password-setup link as a credential and run it in a private terminal.

## Expired-row cleanup

Run cleanup daily via cron or a scheduled job:

```bash
C="docker compose --env-file .env.production -f docker-compose.prod.yml"
$C run --rm autharis node dist/infrastructure/database/cleanup.js
```

Cleanup deletes `authorization_codes`, `access_tokens`, `refresh_tokens`, `sessions`, and `email_tokens` past their expiry plus a 7-day grace period. `audit_events` are kept.

## Log handling

Autharis logs structured JSON via `pino` and `pino-http` to stdout/stderr.

- Request logs omit query strings to avoid leaking `state` or authorization codes.
- Sensitive fields (`authorization`, `cookie`, `set-cookie`, `password`, `token`, `code`, `code_verifier`, `client_secret`, `access_token`, `refresh_token`, `id_token`) are redacted.
- `/health` requests are excluded from HTTP access logs.
- In production, `ConsoleMailer` refuses to start because it would print one-time links. Always configure `SMTP_URL` and `MAIL_FROM`.
- Do not copy `create-admin.js` output (which contains a one-time setup link) into shared log sinks.

## Signing key rotation

Rotate signing keys without interrupting token verification:

1. Generate a new key pair with `scripts/generate-signing-key.sh`.
2. Copy the new public PEM into `AUTHARIS_EXTRA_PUBLIC_KEYS_DIR` and restart. This publishes the new `kid` before it is used.
3. Wait at least 24 hours for client JWKS caches to refresh.
4. Copy the old public PEM into the extra directory, remove the new public PEM from the extra directory (leaving it there is deduplicated by `kid` in `/jwks`, but removing it avoids forgetting it during a later rotation or compromise), set `AUTHARIS_SIGNING_KEY_PATH` to the new private key, and restart. New tokens use the new key while old tokens remain verifiable.
5. Once the old key's last token has expired plus the cache window (at least `ID_TOKEN_TTL_SECONDS` plus 24 hours), remove its public PEM and restart.

## Compromised signing key

Switch to a fresh key immediately and remove the compromised public PEM from the extra directory in the same restart, so tokens signed by it stop validating. Revoke sessions and tokens as needed through the admin action (`POST /admin/api/users/:id/revoke-sessions`, which is per-user and records `admin.user_access_revoked`; there is currently no global revoke-all endpoint). Investigate relevant audit logs, and record the incident externally (there is currently no endpoint or CLI for writing a standalone custom audit event).

## Upgrade procedure

1. Back up the database (see [backup-and-recovery.md](./backup-and-recovery.md)).
2. Pull or build the new container image.
3. Run migrations:
   ```bash
   C="docker compose --env-file .env.production -f docker-compose.prod.yml"
   $C run --rm autharis node dist/infrastructure/database/migrate-cli.js
   ```
4. Restart Autharis:
   ```bash
   $C up -d autharis
   ```
5. Verify `/ready` returns `200`, `/.well-known/openid-configuration` returns the expected issuer and endpoints, and perform a real login.

## Rollback procedure

- Start the previous container image tag.
- If a migration is not backward compatible with the previous image, restore the pre-upgrade database dump taken before upgrading.
