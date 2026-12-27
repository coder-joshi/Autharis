# Autharis

**Your identity infrastructure. Your control.**

Autharis is a self-hostable identity and authentication platform built around OpenID Connect (OIDC) and OAuth 2.0. It runs as a modular monolith backed by PostgreSQL and includes an admin dashboard for managing clients, users, and audit logs.

> **Project status:** Pre-release. Autharis is **not** production-ready yet. See [docs/production-readiness.md](docs/production-readiness.md) for open criteria. OpenID Connect conformance testing has **not yet been run** — see [docs/conformance.md](docs/conformance.md). Autharis does not claim OpenID Connect certification or conformance.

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
| OpenID Connect conformance suite                         | Planned                | Not yet run; see [docs/conformance.md](docs/conformance.md)                                                                                        |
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

## Example Applications

Runnable zero-dependency examples (Node.js 22+):

- [examples/confidential-client/](examples/confidential-client/README.md) — Server-side confidential client using Authorization Code + PKCE (`S256`) and `client_secret_basic`, ID token verification via `/jwks`, `/userinfo`, and `/revoke`.
- [examples/public-spa/](examples/public-spa/README.md) — Browser SPA public client using Web Crypto PKCE (`S256`), `token_endpoint_auth_method: "none"`, `/userinfo`, and `/revoke`.

## Known Limitations

From [docs/threat-model.md](docs/threat-model.md):

- No multi-factor authentication. Add TOTP or WebAuthn before production use.
- No password breach check (for example the Have I Been Pwned range API).
- One-instance rate limiting until a shared store is added.
- Opaque access tokens require introspection for any separate resource server (not implemented).
- No front-channel or back-channel logout; clients are not told when a user signs out.
- The email provider is a placeholder (`ConsoleMailer`) until you configure `SMTP_URL` and `MAIL_FROM`.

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
- [docs/conformance.md](docs/conformance.md) — OpenID Connect conformance record (not yet run)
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
