# Production Readiness Criteria

Autharis is pre-release software and is **not** ready for public production use until every item below is verified and recorded.

- [ ] **Not done** — An independent security review of the OAuth 2.0 and OpenID Connect code has been completed, and all findings are fixed or documented.
  - Evidence: No independent security review or penetration-test report is recorded in the repo. `docs/threat-model.md` states it is not a security audit or penetration-test report.
- [x] **Done** — The OpenID Connect conformance run is recorded in [conformance.md](conformance.md) with no unexplained failures.
  - Evidence: Recorded in `docs/conformance.md` on `2026-12-28` (Basic OP profile, plan `zX1mvKAqCBQxo`, suite `5.3.6`): 35 tests — 21 passed, 5 warning, 4 review, 5 skipped, 0 failed. Every prior failure (`oidcc-ensure-post-request-succeeds` fixed in `58de6fb`, `oidcc-prompt-none-not-logged-in` cleared cookie re-run), warning, manual review, and skip is explained. Note: interoperability evidence for the Basic OP subset only, not certification.
- [ ] **Not done** — Multi-factor authentication (TOTP or WebAuthn) is implemented, at least for administrators.
  - Evidence: No TOTP, WebAuthn, or MFA implementation exists in `apps/server/src/`. Listed under Known limitations in `docs/threat-model.md`.
- [ ] **Partial** — A real email provider is configured and tested (replacing `ConsoleMailer`).
  - Evidence: `SmtpMailer` (`nodemailer`) is implemented in `apps/server/src/infrastructure/mail/mailer.ts`, and `getMailer()` throws in `NODE_ENV=production` if `SMTP_URL` is unset. Testing has only been done with Gmail from a laptop, not a production transactional mail provider.
- [ ] **Not done** — Rate limiting uses a shared store (for example Redis with `rate-limit-redis` or a PostgreSQL-backed store) if more than one instance runs.
  - Evidence: `apps/server/src/infrastructure/rate-limiting/rate-limit.middleware.ts` uses `express-rate-limit` with its default in-memory store (no `store` option; no `rate-limit-redis` or PostgreSQL store in `package.json`). Single-instance only until a shared store is added.
- [ ] **Not done** — Signing-key rotation and compromise procedures ([operations.md](operations.md)) have been rehearsed.
  - Evidence: Procedures are documented in `docs/operations.md` and `scripts/generate-signing-key.sh` exists, but no rehearsal record is in the repository.
- [ ] **Not done** — Backup and restore procedures have been rehearsed on a clean database/host.
  - Evidence: Procedures are documented in `docs/backup-and-recovery.md`, but no clean-host restore rehearsal record is in the repository.
- [ ] **Partial** — HTTPS is enforced end to end, and `TRUST_PROXY` is set to the exact reverse-proxy hop count (never `true`).
  - Evidence: Enforced in code/config (`apps/server/src/config/env.ts` requires `https://` for `AUTHARIS_ISSUER` in production and rejects `TRUST_PROXY=true`; `apps/server/src/app.ts` sets `trust proxy` and `helmet()`; `apps/server/src/modules/sessions/session.cookies.ts` uses `__Host-` and `secure: true` in production; `docker-compose.prod.yml` binds `3000` to `127.0.0.1` behind `Caddyfile`). Live production HTTPS termination and exact hop count are not verified in the repo.
- [ ] **Partial** — CI, CodeQL, secret scanning, and dependency scanning are green on `main`.
  - Evidence: Workflows exist (`.github/workflows/ci.yml`, `.github/workflows/security.yml`, `.github/workflows/docker.yml`, `.github/dependabot.yml`). Verify on GitHub that CI (`check`, `audit`), CodeQL, secret scanning (gitleaks / GitHub secret scanning), and dependency scanning are all green on `main`.
