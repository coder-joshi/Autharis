# Production Readiness Criteria

Autharis is pre-release software and is **not** ready for public production use until every item below is verified and recorded.

- [ ] An independent security review of the OAuth 2.0 and OpenID Connect code has been completed, and all findings are fixed or documented.
- [ ] The OpenID Connect conformance run is recorded in [conformance.md](conformance.md) with no unexplained failures.
- [ ] Multi-factor authentication (TOTP or WebAuthn) is implemented, at least for administrators.
- [ ] A real email provider is configured and tested (replacing `ConsoleMailer`).
- [ ] Rate limiting uses a shared store (for example Redis with `rate-limit-redis` or a PostgreSQL-backed store) if more than one instance runs.
- [ ] Signing-key rotation and compromise procedures ([operations.md](operations.md)) have been rehearsed.
- [ ] Backup and restore procedures have been rehearsed on a clean database/host.
- [ ] HTTPS is enforced end to end, and `TRUST_PROXY` is set to the exact reverse-proxy hop count (never `true`).
- [ ] CI, CodeQL, secret scanning, and dependency scanning are green on `main`.
