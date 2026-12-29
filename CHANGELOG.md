# Changelog

All notable changes to Autharis will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html). Below `1.0.0`, a minor version may include breaking changes.

## [Unreleased]

## [0.2.0] - 2026-12-29

Pre-release built on top of `v0.1.0`. Below `1.0.0`, minor versions (`0.x.0`) may include breaking changes (see [docs/compatibility.md](docs/compatibility.md)).

### Added

- UI mockups under `docs/mockups/` (PR #45).
- Shared card layout and stylesheet (`auth.css`) with restyled login, registration, email verification, password reset, and consent pages (PR #46).
- Redesigned `/account` page with connected apps list, consent list queries, device/date formatters, remove-access confirmation flow, and account isolation tests (PR #47).
- Additional security audit tests covering `POST /login` IP and email rate limiting, signing key reload persistence across restarts, tampered access/refresh tokens, expired and tampered-signature ID tokens, and client secret SHA-256 hash verification.
- Draft release notes in `docs/release-notes-v0.2.0.md`.

### Changed

- Updated `README.md` with environment variable reference, Render deployment instructions, known limitations, and OpenID conformance run status.

### Upgrade Notes

- **Database migrations:** No new migrations since `v0.1.0` (`drizzle/0000_init.sql` through `drizzle/0006_refresh-tokens.sql`).
- **Environment variables:** No new environment variables since `v0.1.0`. See [docs/configuration.md](docs/configuration.md).

### Notes

- OpenID Foundation conformance suite (`5.3.6`, **Basic OP profile**, plan `zX1mvKAqCBQxo`, variant `server_metadata=discovery`, `client_registration=static_client`, run `2026-12-28`): **35 tests run — 21 passed, 5 warning, 4 review, 5 skipped, 0 failed** (see [docs/conformance.md](docs/conformance.md)). Interoperability evidence only; Autharis is **not** OpenID Certified.
- Production-readiness criteria remain open (see [docs/production-readiness.md](docs/production-readiness.md)). Autharis is **not** production-ready yet.

## [0.1.0] - 2026-12-28

Initial pre-release (tagged at `af1f0d8`). Below `1.0.0`, minor versions (`0.x.0`) may include breaking changes (see [docs/compatibility.md](docs/compatibility.md)).

### Added

- Modular monolith server (Express 5, TypeScript, Zod, Drizzle ORM, PostgreSQL 17).
- User registration, login, email verification, password reset, and session management.
- OAuth 2.0 / OIDC Authorization Code Flow with PKCE (`S256`), discovery (`/.well-known/openid-configuration`), `/jwks`, RS256 ID tokens, `/userinfo`, `/revoke`, and RP-initiated `/logout`.
- Refresh token rotation with family revocation on reuse.
- Admin dashboard (`/admin`) and CSRF-protected `/admin/api/*` endpoints for clients, users, sessions, and audit logs.
- CLI tools for migrations (`node dist/infrastructure/database/migrate-cli.js`), admin bootstrap (`node dist/cli/create-admin.js`), and expired-row cleanup (`node dist/infrastructure/database/cleanup.js`).
- Docker Compose deployment setup with non-root runtime image (no `npm`, `npx`, or `corepack`), Caddy reverse proxy config, and operational runbooks.
- Developer guides under `docs/guides/` (`quick-start.md`, `first-oidc-client.md`, `client-registration.md`, `troubleshooting.md`) and `docs/compatibility.md`.
- Release workflow (`.github/workflows/release.yml`) publishing lowercase GHCR images via `docker/metadata-action` and generating GitHub release notes.
- Public repository checklist (`docs/public-release-checklist.md`).

### Upgrade Notes

Every future release entry must name any new database migrations and environment variables.

- **Current database migrations (`drizzle/`):**
  - Initial user, client, auth/audit, session, authorization, access-token, and refresh-token migrations (apply with `node dist/infrastructure/database/migrate-cli.js` in Docker or `npm run db:migrate` locally).
- **Environment variables:** See [docs/configuration.md](docs/configuration.md) for the complete list (`NODE_ENV`, `PORT`, `AUTHARIS_ISSUER`, `DATABASE_URL`, `DB_POOL_MAX`, `TRUST_PROXY`, `REQUIRE_EMAIL_VERIFICATION`, `SESSION_IDLE_TTL_SECONDS`, `SESSION_ABSOLUTE_TTL_SECONDS`, `AUTH_CODE_TTL_SECONDS`, `ACCESS_TOKEN_TTL_SECONDS`, `ID_TOKEN_TTL_SECONDS`, `REFRESH_TOKEN_TTL_SECONDS`, `REFRESH_ABSOLUTE_TTL_SECONDS`, `AUTHARIS_SIGNING_KEY_PATH`, `AUTHARIS_EXTRA_PUBLIC_KEYS_DIR`, `DASHBOARD_DIR`, `SMTP_URL`, `MAIL_FROM`, `POSTGRES_PASSWORD`, `TEST_DATABASE_URL`).

### Notes

- OpenID Foundation conformance suite (`5.3.6`, **Basic OP profile**, plan `zX1mvKAqCBQxo`, variant `server_metadata=discovery`, `client_registration=static_client`, run `2026-12-28`): **35 tests run — 21 passed, 5 warning, 4 review, 5 skipped, 0 failed** (see [docs/conformance.md](docs/conformance.md)). Interoperability evidence only; Autharis is **not** OpenID Certified.
- Production-readiness criteria remain open (see [docs/production-readiness.md](docs/production-readiness.md)). Autharis is **not** production-ready yet.
