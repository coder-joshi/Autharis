# Autharis v0.2.0 (Pre-release)

Pre-release update to **Autharis**, a self-hostable OpenID Connect (OIDC) and OAuth 2.0 provider built with Express 5, TypeScript, Zod, Drizzle ORM, and PostgreSQL 17, with a React admin dashboard.

> **Status:** Pre-release — **not** production-ready yet. Below `1.0.0`, minor versions (`0.x.0`) may introduce breaking changes. See [docs/production-readiness.md](production-readiness.md) for open criteria.

## What Changed Since `v0.1.0`

- **Auth UI redesign (PR #46):** Shared card layout and stylesheet (`auth.css`) across login, registration, email verification, password reset, and consent screens.
- **Account page redesign (PR #47):** Updated `/account` with connected apps list, consent list queries, device/date formatters, remove-access confirmation flow, and isolation tests.
- **UI mockups (PR #45):** Reference mockups added under `docs/mockups/`.
- **Security audit tests:** Added tests for `POST /login` IP and email rate limiting, signing key reload persistence across restarts, tampered access/refresh tokens, expired and tampered-signature ID tokens, and explicit client secret SHA-256 hash verification.
- **Documentation:** Updated `README.md` with environment variables, Render deployment steps, known limitations, and conformance run results; updated `CHANGELOG.md` for `v0.2.0`.

## OpenID Conformance Test Run

Autharis was tested against the OpenID Foundation conformance suite (interoperability evidence only — **not OpenID Certified**):

- **Suite:** OpenID Foundation conformance suite `5.3.6` (`https://certification.openid.net`)
- **Profile / Plan:** OpenID Connect Core: Basic Certification Profile Authorization server test (`zX1mvKAqCBQxo`)
- **Variant:** `server_metadata=discovery`, `client_registration=static_client`
- **Date:** `2026-12-28`
- **Result:** **35 tests run — 21 passed, 5 warning, 4 review, 5 skipped, 0 failed**

All warnings (deliberate design choices such as `email` claim in `id_token` and unsupported optional parameters), manual review screenshot modules, and skips (`address`/`phone`/`offline_access`/unsigned request objects) are documented in [docs/conformance.md](conformance.md).

## Verification

- `npm test`: **20/20 test files, 225/225 tests passed** against PostgreSQL 17.
- `npm run typecheck`: **PASS** (0 errors).
- `npm run lint`: **PASS** (0 errors, 1 pre-existing warning in `apps/server/src/types/express.d.ts`).
- `npm run db:check`: **PASS**.
- `npm run build` & `npm run dashboard:build`: **PASS**.

## Known Limitations

- Not yet independently security-reviewed or penetration-tested.
- No multi-factor authentication (TOTP/WebAuthn) yet.
- In-memory rate limiting (single instance only; shared store needed for horizontal scaling).
- No password breach check (e.g. HIBP).
- Opaque access tokens have no introspection endpoint for separate resource servers.
- No front-channel or back-channel logout.
- Full `profile` claim set, `acr_values`, request objects (`request`/`request_uri`), `claims` parameter, implicit/hybrid flows, and dynamic client registration are intentionally unsupported.

## Upgrade Notes

- **Database migrations:** None added since `v0.1.0` (`drizzle/0000_init.sql` through `drizzle/0006_refresh-tokens.sql`).
- **Environment variables:** None added since `v0.1.0`. See [docs/configuration.md](configuration.md).
- **Signing keys:** Mount a persistent RSA private key (2048+ bits, PKCS#8 PEM) via `AUTHARIS_SIGNING_KEY_PATH` (on Render, use a **Secret File**). Autharis never generates ephemeral keys and fails fast if the key file is missing or unreadable.
