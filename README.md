# Autharis

**Your identity infrastructure. Your control.**

Autharis is a self-hostable identity and authentication platform built around OpenID Connect (OIDC) and OAuth 2.0. It runs as a modular monolith backed by PostgreSQL and includes an admin dashboard for managing clients, users, and audit logs.

> **Project status:** Pre-release (`v0.1.0`). Autharis is **not** production-ready yet — see [docs/production-readiness.md](docs/production-readiness.md) for open criteria (independent security review, MFA, shared rate-limit store, production transactional email verification, and clean-host restore/rotation rehearsals). On the OpenID Foundation conformance suite (`5.3.6`, Basic OP profile, plan `zX1mvKAqCBQxo`), Autharis ran 35 tests: **21 passed, 5 warning, 4 review, 5 skipped, 0 failed** ([docs/conformance.md](docs/conformance.md)). Autharis is **not** OpenID Certified.

## Feature Status

| Feature                                                  | Status                 | Evidence / Notes                                                                                                                                   |
| -------------------------------------------------------- | ---------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| Identity management & email verification                 | Implemented and tested | `tests/integration/user.test.ts`, `tests/integration/authentication.test.ts`                                                                       |
| Client registration & secret rotation                    | Implemented and tested | `tests/integration/client.test.ts`, `tests/integration/dashboard.test.ts`                                                                          |
| Authorization Code Flow with PKCE (`S256`)               | Implemented and tested | `tests/security/authorization-request.test.ts`, `tests/security/pkce.test.ts`, `tests/security/redirect-uri.test.ts`                               |
| Provider discovery (`/.well-known/openid-configuration`) | Implemented and tested | `tests/integration/discovery.test.ts`                                                                                                              |
| JWKS endpoint (`/jwks`)                                  | Implemented and tested | `tests/integration/discovery.test.ts`, `tests/security/signing-keys.test.ts`                                                                       |
| ID tokens (`RS256`)                                      | Implemented and tested | `tests/integration/token.test.ts`, `tests/security/signing-keys.test.ts`                                                                           |
| UserInfo endpoint (`/userinfo`)                          | Implemented and tested | `tests/integration/userinfo.test.ts`                                                                                                               |
| Session management                                       | Implemented and tested | `tests/integration/session.test.ts`, `tests/security/session-security.test.ts`                                                                     |
| Refresh token rotation & revocation (`/revoke`)          | Implemented and tested | `tests/security/token-lifecycle.test.ts`                                                                                                           |
| RP-initiated logout (`/logout`)                          | Implemented and tested | `tests/integration/logout.test.ts`                                                                                                                 |
| HTTP hardening & authorization boundaries                | Implemented and tested | `tests/security/http-hardening.test.ts`, `tests/security/authorization-boundaries.test.ts`                                                         |
| Health & readiness probes (`/health`, `/ready`)          | Implemented and tested | `tests/integration/health.test.ts`                                                                                                                 |
| Admin dashboard & API (`/admin`)                         | Implemented and tested | `tests/integration/dashboard.test.ts`                                                                                                              |
| PostgreSQL schema & migrations                           | Implemented and tested | `tests/integration/database.test.ts`                                                                                                               |
| Self-hosted Docker deployment                            | Partial                | `Dockerfile`, `docker-compose.prod.yml`, `Caddyfile`, [docs/deployment.md](docs/deployment.md); clean-host restore/rotation rehearsal still manual |
| OpenID Connect conformance suite                         | Basic OP run recorded  | 35 tests on suite `5.3.6` (21 passed, 5 warning, 4 review, 5 skipped, 0 failed; not certified); see [docs/conformance.md](docs/conformance.md)     |
| Multi-factor authentication (TOTP/WebAuthn)              | Planned                | Required before production use                                                                                                                     |
| Shared rate-limit store (multi-instance)                 | Planned                | Required for horizontal scaling                                                                                                                    |
| Token introspection endpoint                             | Planned                | Access tokens are opaque and checked directly against PostgreSQL                                                                                   |

## Technology Stack

| Component          | Technology                                                        |
| ------------------ | ----------------------------------------------------------------- |
| Language           | TypeScript                                                        |
| Runtime            | Node.js (`>=22`)                                                  |
| HTTP framework     | Express 5                                                         |
| Validation         | Zod                                                               |
| Cryptography / JWT | `jose`, `@node-rs/argon2`, Node.js `crypto`                       |
| Database           | PostgreSQL 17                                                     |
| ORM / migrations   | Drizzle ORM, `drizzle-kit`                                        |
| Email              | `nodemailer` (SMTP in production; `ConsoleMailer` in development) |
| Logging            | `pino`, `pino-http`                                               |
| Security headers   | Helmet, `express-rate-limit`                                      |
| Admin dashboard    | React 19, Vite, Tailwind CSS (`apps/dashboard`)                   |
| Testing            | Vitest, Supertest                                                 |
| Linting / format   | ESLint, Prettier                                                  |

## Quick Start (Local Development)

### Prerequisites

- Node.js 22+ and npm
- PostgreSQL 17+
- Bash and OpenSSL (for generating signing keys)

### 1. Clone and install

```bash
git clone https://github.com/coder-joshi/Autharis.git
cd Autharis
npm install
npm --prefix apps/dashboard install
```

### 2. Configure environment and signing key

```bash
cp .env.example .env
./scripts/generate-signing-key.sh
```

Edit `.env` to set `DATABASE_URL`, `TEST_DATABASE_URL` (must end in `_test`), `AUTHARIS_ISSUER` (`http://localhost:3000`), and `AUTHARIS_SIGNING_KEY_PATH`. Never commit `.env` or `.pem` files.

### 3. Migrate and bootstrap an admin

```bash
npm run db:migrate
npm run admin:create -- you@example.com
```

Open the one-time setup link printed by the CLI to set your administrator password.

### 4. Run the server and dashboard

```bash
npm run dashboard:build
npm run dev
```

The server listens on `http://localhost:3000`, and the admin dashboard is served at `http://localhost:3000/admin`.

### 5. Run checks and tests

```bash
npm run validate
```

Or individually: `npm test`, `npm run typecheck`, `npm run lint`, `npm run format:check`, `npm run db:check`, `npm run build`.

## Environment Variables

See [docs/configuration.md](docs/configuration.md) for the full reference. Copy `.env.example` to `.env` for local development and never commit real values.

| Variable                         | Default                         | Required   | Description                                                                         |
| -------------------------------- | ------------------------------- | ---------- | ----------------------------------------------------------------------------------- |
| `NODE_ENV`                       | `development`                   | no         | `production` enables `Secure` and `__Host-` cookies and the `https://` issuer check |
| `PORT`                           | `3000`                          | no         | HTTP listen port                                                                    |
| `AUTHARIS_ISSUER`                | none                            | yes        | Public origin, no path or trailing slash (`https://` required in production)        |
| `DATABASE_URL`                   | none                            | yes        | PostgreSQL connection string                                                        |
| `DB_POOL_MAX`                    | `10`                            | no         | Connection pool size                                                                |
| `TRUST_PROXY`                    | `false`                         | no         | Proxy hop count (for example `1`); never `true`                                     |
| `REQUIRE_EMAIL_VERIFICATION`     | `true`                          | no         | Block login until the user's email is verified                                      |
| `SESSION_IDLE_TTL_SECONDS`       | `7200`                          | no         | Idle session limit (2 hours)                                                        |
| `SESSION_ABSOLUTE_TTL_SECONDS`   | `43200`                         | no         | Absolute session limit (12 hours)                                                   |
| `AUTH_CODE_TTL_SECONDS`          | `60`                            | no         | Authorization code lifetime (10–600 seconds)                                        |
| `ACCESS_TOKEN_TTL_SECONDS`       | `600`                           | no         | Access token lifetime (60–3600 seconds)                                             |
| `ID_TOKEN_TTL_SECONDS`           | `600`                           | no         | ID token lifetime (60–3600 seconds)                                                 |
| `REFRESH_TOKEN_TTL_SECONDS`      | `1209600`                       | no         | Refresh token lifetime from each use (14 days)                                      |
| `REFRESH_ABSOLUTE_TTL_SECONDS`   | `2592000`                       | no         | Refresh family absolute limit (30 days)                                             |
| `AUTHARIS_SIGNING_KEY_PATH`      | none                            | yes        | RSA PKCS#8 PEM private key path (2048 bits or more)                                 |
| `AUTHARIS_EXTRA_PUBLIC_KEYS_DIR` | none                            | no         | Directory of extra public PEMs published in `/jwks`                                 |
| `DASHBOARD_DIR`                  | auto                            | no         | Built dashboard directory (`/app/dashboard/dist` in Docker)                         |
| `SMTP_URL`                       | none                            | production | SMTP URL (for example `smtp://...` or `smtps://...`)                                |
| `MAIL_FROM`                      | `Autharis <no-reply@localhost>` | production | Sender address for verification and password-reset emails                           |
| `POSTGRES_PASSWORD`              | none                            | compose    | Database password used by Docker Compose                                            |
| `TEST_DATABASE_URL`              | none                            | tests      | Test PostgreSQL URL (database name must end in `_test`)                             |

## Docker Deployment

The production Docker runtime image (`Dockerfile`) intentionally removes `npm`, `npx`, and `corepack`. Run container commands directly with `node dist/...`:

```bash
C="docker compose --env-file .env.production -f docker-compose.prod.yml"
$C build
$C up -d db
$C run --rm autharis node dist/infrastructure/database/migrate-cli.js
$C up -d autharis
$C run --rm autharis node dist/cli/create-admin.js you@example.com
```

See [docs/deployment.md](docs/deployment.md) for full reverse proxy, signing key, backup, and cleanup instructions.

## Render Deployment

Autharis deploys on Render as a **Docker** Web Service using the root `Dockerfile`:

1. **Database:** Provision a PostgreSQL 17 database (for example Neon). Use the pooled URL for `DATABASE_URL` on Render and the direct URL when running migrations.
2. **Signing key (persistence):** Render's container filesystem is ephemeral. Generate an RSA private key (2048+ bits, PKCS#8 PEM) locally, upload it as a Render **Secret File** (for example `signing.private.pem`, mounted at `/etc/secrets/signing.private.pem`), and set `AUTHARIS_SIGNING_KEY_PATH` to that exact path. Autharis never generates ephemeral keys and fails fast on startup if the key file is missing or unreadable.
3. **Environment variables:** Set `NODE_ENV=production`, `PORT=3000`, `TRUST_PROXY=1`, `AUTHARIS_ISSUER=https://<your-service>.onrender.com` (no trailing slash), `DATABASE_URL`, `AUTHARIS_SIGNING_KEY_PATH`, `SMTP_URL`, `MAIL_FROM`, and `REQUIRE_EMAIL_VERIFICATION=true`.
4. **Health check:** Set Render's Health Check Path to `/health` (does not hit PostgreSQL). Use `/ready` to verify database connectivity after migrations.
5. **Migrations & admin bootstrap:** Because Render's free tier has no shell, run `npm run db:migrate` and `npm run admin:create -- you@example.com` from your machine with `DATABASE_URL` (direct) and `AUTHARIS_ISSUER` set temporarily in your shell.
6. **SMTP:** Render Free blocks outbound SMTP ports `25`, `465`, and `587`; verify outbound connectivity if using another port (such as `2525` with STARTTLS) or a paid plan. Verify exact `TRUST_PROXY` hop count and Secret File permissions for the non-root runtime user (`uid 10001`) in live logs.

## Example Application

- [examples/express-client/](examples/express-client/README.md) — Server-side public client using `express`, `express-session`, and `openid-client` (PKCE `S256`, no custom token validation).

## Known Limitations

From [docs/threat-model.md](docs/threat-model.md):

- No independent security review or penetration test has been completed yet.
- No multi-factor authentication. Add TOTP or WebAuthn before production use.
- No password breach check (for example the Have I Been Pwned range API).
- One-instance rate limiting until a shared store is added.
- Opaque access tokens require introspection for any separate resource server (not implemented).
- No front-channel or back-channel logout; clients are not told when a user signs out.
- The email provider is a placeholder (`ConsoleMailer`) until you configure `SMTP_URL` and `MAIL_FROM`.
- Full OIDC `profile` claim set, `acr_values`, request objects (`request`/`request_uri`), `claims` parameter, implicit/hybrid flows, and dynamic client registration are intentionally unsupported (see [docs/conformance.md](docs/conformance.md)).

## Documentation

- [docs/guides/quick-start.md](docs/guides/quick-start.md) — Local and Docker quick start
- [docs/guides/client-registration.md](docs/guides/client-registration.md) — Registering confidential and public clients
- [docs/guides/first-oidc-client.md](docs/guides/first-oidc-client.md) — Configuring your first OIDC client
- [docs/guides/troubleshooting.md](docs/guides/troubleshooting.md) — Symptom/cause quick reference and fixes
- [docs/api-reference.md](docs/api-reference.md) — HTTP endpoint reference
- [docs/configuration.md](docs/configuration.md) — Environment variable reference
- [docs/deployment.md](docs/deployment.md) — Production deployment with Docker Compose and Caddy/nginx
- [docs/operations.md](docs/operations.md) — Migrations, admin bootstrap, cleanup, key rotation, upgrades
- [docs/backup-and-recovery.md](docs/backup-and-recovery.md) — Database and signing-key backup/restore
- [docs/token-policy.md](docs/token-policy.md) — Token lifetimes, rotation, and revocation rules
- [docs/compatibility.md](docs/compatibility.md) — Versioning, stable surface, and security-fix policy
- [docs/architecture.md](docs/architecture.md) — System architecture and module boundaries
- [docs/threat-model.md](docs/threat-model.md) — Threat model and mitigations
- [docs/conformance.md](docs/conformance.md) — OpenID Connect conformance record (Basic OP run, not certified)
- [docs/production-readiness.md](docs/production-readiness.md) — Pre-production checklist
- [docs/public-release-checklist.md](docs/public-release-checklist.md) — Public repository & release checklist
- [SECURITY.md](SECURITY.md) — Vulnerability reporting policy
- [CONTRIBUTING.md](CONTRIBUTING.md) — Contribution guidelines
- [CHANGELOG.md](CHANGELOG.md) — Release history

## Contributing

Contributions are welcome. Please read [CONTRIBUTING.md](CONTRIBUTING.md) before opening a pull request.

## Security

Report security vulnerabilities privately as described in [SECURITY.md](SECURITY.md). Do not open public issues for security vulnerabilities.

## License

Autharis is licensed under the MIT License. See [LICENSE](LICENSE).
