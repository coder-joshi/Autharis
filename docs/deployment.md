# Deployment

This guide covers deploying Autharis with Docker Compose behind an HTTPS reverse proxy.

## Prerequisites

- Docker Engine with Docker Compose v2
- A public domain pointing at your host (for HTTPS certificates)
- An SMTP server or mail provider (for local testing, Mailpit can be used)

## 1. Prepare `.env.production`

Create `.env.production` on the server (never commit it) with the following variables:

- `NODE_ENV=production`
- `AUTHARIS_ISSUER` — exact public `https://` origin with no trailing slash (for example `https://id.example.com`)
- `TRUST_PROXY=1` — set to the number of reverse proxies in front of Autharis (never `true`)
- `POSTGRES_PASSWORD` — strong random hex password (e.g. generated with `openssl rand -hex 16`)
- `SMTP_URL` — SMTP connection URL for your mail provider (e.g. `smtp://...` or `smtps://...`). An invalid `SMTP_URL` fails startup, and `docker-compose.prod.yml` (`restart: unless-stopped`) will keep restarting the container until it is corrected.
- `MAIL_FROM` — sender address (for example `Autharis <no-reply@id.example.com>`)

See [configuration.md](./configuration.md) for optional variables and defaults.

Note: `docker-compose.prod.yml` constructs `DATABASE_URL` from `POSTGRES_PASSWORD` and sets `AUTHARIS_SIGNING_KEY_PATH` and `AUTHARIS_EXTRA_PUBLIC_KEYS_DIR` to paths under `/keys`.

## 2. Generate and install the signing key

Generate an RSA 3072-bit key pair (never commit `.pem` files). On Windows, run this script in Git Bash:

```bash
./scripts/generate-signing-key.sh
```

The script writes a timestamped file (`signing-<stamp>.private.pem`) into `.keys/` (or the directory you pass as the first argument). Copy and rename it to `keys/signing-current.private.pem` to match `AUTHARIS_SIGNING_KEY_PATH: /keys/signing-current.private.pem` in `docker-compose.prod.yml`. On Linux, grant read access only to the container user (`uid:gid 10001:10001`):

```bash
mkdir -p keys/public
cp .keys/signing-<stamp>.private.pem keys/signing-current.private.pem
sudo chown 10001:10001 keys/signing-current.private.pem
chmod 400 keys/signing-current.private.pem
```

Keep an encrypted offline backup of the private key. On Kubernetes or Swarm, mount it from your secret manager at `/keys/signing-current.private.pem`.

## 3. Configure HTTPS and reverse proxy

Autharis must only be reachable over HTTPS in production. The Compose file binds port `3000` only to `127.0.0.1`.

### Caddy (recommended)

Edit `Caddyfile` to replace `id.example.com` with your real domain:

```caddyfile
id.example.com {
	reverse_proxy 127.0.0.1:3000
}
```

Caddy obtains TLS certificates automatically and sets forwarding headers.

### nginx

If you use nginx instead of Caddy, redirect HTTP to HTTPS and forward these headers explicitly:

- `Host`
- `X-Forwarded-For`
- `X-Forwarded-Proto`

With one reverse proxy in front of Autharis, set `TRUST_PROXY=1`.

## 4. Build, start, and migrate

Always pass `--env-file .env.production -f docker-compose.prod.yml` so Compose resolves `${POSTGRES_PASSWORD}`:

```bash
C="docker compose --env-file .env.production -f docker-compose.prod.yml"
$C build
$C up -d db
$C run --rm autharis node dist/infrastructure/database/migrate-cli.js
$C up -d autharis
```

Check readiness:

```bash
curl -fsS https://id.example.com/ready
curl -fsS https://id.example.com/.well-known/openid-configuration
```

`/ready` should return HTTP `200`. If the `autharis` container keeps restarting instead (for example due to an invalid `SMTP_URL` or `AUTHARIS_ISSUER`), inspect the startup error with `$C logs autharis`.

## 5. Bootstrap the first administrator

There is no public sign-up path to admin. Create the first administrator via the CLI:

```bash
$C run --rm autharis node dist/cli/create-admin.js you@example.com
```

The command prints a one-time password-setup link valid for 30 minutes. Treat that link as a credential and do not share it in logs. Open it in a browser, set a password, then sign in at `/admin`.

## 6. Local SMTP test (optional)

To test email delivery locally without a real mail provider, run Mailpit:

```bash
docker run -p 8025:8025 -p 1025:1025 axllent/mailpit
```

Set `SMTP_URL=smtp://localhost:1025` (or the appropriate container/host address) and view sent messages at `http://localhost:8025`.

## 7. Schedule expired-row cleanup

Schedule a daily cron job to purge expired authorization codes, access tokens, refresh tokens, sessions, and email tokens (audit events are retained):

```bash
0 3 * * * cd /path/to/autharis && docker compose --env-file .env.production -f docker-compose.prod.yml run --rm autharis node dist/infrastructure/database/cleanup.js
```

## 8. Verify a clean installation

Confirm all of the following before using the instance:

1. A bad config (for example a trailing slash on `AUTHARIS_ISSUER`) fails startup with a clear error.
2. Database initializes via `migrate-cli.js` and `/ready` returns `200`.
3. The first administrator is created with `create-admin.js` and can sign in to `/admin`.
4. Registering and logging in works, with verification email delivered via SMTP.
5. Restarting the container and running `docker compose down` / `up` preserves all data.
6. A backup restored onto a second clean machine contains the same users (see [backup-and-recovery.md](./backup-and-recovery.md)).
7. Signing key rotation completes without invalidating a live session (see [operations.md](./operations.md)).
