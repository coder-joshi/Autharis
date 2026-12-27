# Changelog

All notable changes to Autharis will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html) once a stable release is tagged.

## [Unreleased]

Pre-release preparation. No release has been tagged or published yet.

### Added

- Modular monolith server (Express 5, TypeScript, Zod, Drizzle ORM, PostgreSQL 17).
- User registration, login, email verification, password reset, and session management.
- OAuth 2.0 / OIDC Authorization Code Flow with PKCE (`S256`), discovery (`/.well-known/openid-configuration`), `/jwks`, RS256 ID tokens, `/userinfo`, `/revoke`, and RP-initiated `/logout`.
- Refresh token rotation with family revocation on reuse.
- Admin dashboard (`/admin`) and CSRF-protected `/admin/api/*` endpoints for clients, users, sessions, and audit logs.
- CLI tools for migrations (`migrate-cli.js`), admin bootstrap (`create-admin.js`), and expired-row cleanup (`cleanup.js`).
- Docker Compose deployment setup with non-root runtime image (no `npm`, `npx`, or `corepack`), Caddy reverse proxy config, and operational runbooks.
- Developer guides (`docs/integration-guide.md`, `docs/api-reference.md`, `docs/troubleshooting.md`).
- Zero-dependency example apps (`examples/confidential-client/`, `examples/public-spa/`).
- Release workflow (`.github/workflows/release.yml`) and public repository checklist (`docs/public-release-checklist.md`).

### Notes

- OpenID Connect conformance testing has not yet been run (see [docs/conformance.md](docs/conformance.md)).
- Production-readiness criteria remain open (see [docs/production-readiness.md](docs/production-readiness.md)).
