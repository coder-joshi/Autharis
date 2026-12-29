# Autharis v0.1.0 (Pre-release)

Initial pre-release of **Autharis**, a self-hostable OpenID Connect (OIDC) and OAuth 2.0 provider built with Express 5, TypeScript, Zod, Drizzle ORM, and PostgreSQL 17, with a React admin dashboard.

> **Status:** Pre-release — **not** production-ready yet. Below `1.0.0`, minor versions (`0.x.0`) may introduce breaking changes. See [docs/production-readiness.md](production-readiness.md) for open criteria.

## Highlights

- **OAuth 2.0 / OIDC Core:** Authorization Code Flow with mandatory PKCE (`S256`) for public clients, discovery (`/.well-known/openid-configuration`), `/jwks`, RS256 ID tokens, `/userinfo`, `/revoke`, and RP-initiated `/logout`.
- **Token lifecycle & security hardening:** Single-use authorization codes with replay revocation, refresh token rotation with family reuse detection, exact redirect URI matching, Argon2id password hashing, SHA-256 hashed client secrets/tokens, CSRF & Origin checks, Helmet headers, and per-route rate limiting.
- **Identity & account management:** Registration, email verification, password reset, session tracking, device sign-out, and app consent revocation (`/account`).
- **Admin dashboard & CLI:** React 19 dashboard at `/admin` backed by CSRF-protected `/admin/api/*` endpoints, plus CLI scripts for database migrations, admin bootstrap, and expired-row cleanup.
- **Deployment:** Non-root Docker image (`Dockerfile`), Docker Compose + Caddy setup, and Render Docker deployment notes in `README.md`.

## OpenID Conformance Test Run

Autharis was tested against the OpenID Foundation conformance suite (interoperability evidence only — **not OpenID Certified**):

- **Suite:** OpenID Foundation conformance suite `5.3.6` (`https://certification.openid.net`)
- **Profile / Plan:** OpenID Connect Core: Basic Certification Profile Authorization server test (`zX1mvKAqCBQxo`)
- **Variant:** `server_metadata=discovery`, `client_registration=static_client`
- **Date:** `2026-12-28`
- **Result:** **35 tests run — 21 passed, 5 warning, 4 review, 5 skipped, 0 failed**

All warnings (deliberate design choices such as `email` claim in `id_token` and unsupported optional parameters), manual review screenshot modules, and skips (`address`/`phone`/`offline_access`/unsigned request objects) are documented in [docs/conformance.md](conformance.md).

## Known Limitations

- Not yet independently security-reviewed or penetration-tested.
- No multi-factor authentication (TOTP/WebAuthn) yet.
- In-memory rate limiting (single instance only; shared store needed for horizontal scaling).
- No password breach check (e.g. HIBP).
- Opaque access tokens have no introspection endpoint for separate resource servers.
- No front-channel or back-channel logout.
- Full `profile` claim set, `acr_values`, request objects (`request`/`request_uri`), `claims` parameter, implicit/hybrid flows, and dynamic client registration are intentionally unsupported.

## Upgrade & Verification Notes

- **Database migrations:** Run `npm run db:migrate` (local) or `node dist/infrastructure/database/migrate-cli.js` (Docker) to apply `drizzle/0000_init.sql` through `drizzle/0006_refresh-tokens.sql`.
- **Signing keys:** Mount a persistent RSA private key (2048+ bits, PKCS#8 PEM) via `AUTHARIS_SIGNING_KEY_PATH` (on Render, use a **Secret File**). Autharis never generates ephemeral keys and fails fast if the key file is missing or unreadable.
- **Note:** Automated live-database Vitest runs must be verified with PostgreSQL running before tagging/publishing.
