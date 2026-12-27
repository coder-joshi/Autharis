# Contributing to Autharis

Thanks for your interest in contributing. Autharis is currently pre-release software; APIs and schema may change.

## Local Setup

1. Install Node.js 22+, PostgreSQL 17+, Bash, and OpenSSL.
2. Install dependencies:
   ```bash
   npm install
   npm --prefix apps/dashboard install
   ```
3. Copy `.env.example` to `.env` and configure `DATABASE_URL`, `TEST_DATABASE_URL` (database name must end with `_test`), `AUTHARIS_ISSUER` (`http://localhost:3000`), and `AUTHARIS_SIGNING_KEY_PATH`.
4. Generate a local signing key:
   ```bash
   ./scripts/generate-signing-key.sh
   ```
5. Run migrations:
   ```bash
   npm run db:migrate
   ```

## Before Opening a Pull Request

Run the full validation suite:

```bash
npm run validate
```

If you changed the dashboard (`apps/dashboard`), also run:

```bash
npm run dashboard:build
```

### Guidelines

- Keep changes focused and small.
- Use Conventional Commit messages (for example `feat:`, `fix:`, `docs:`, `test:`).
- Add or update tests for behavior changes, especially security-sensitive paths.
- Update documentation whenever endpoints, configuration, or behavior change.
- Do not commit `.env` files, `.pem` keys, credentials, or database dumps.
- Never claim OpenID Connect certification or conformance in docs or PRs.
- Do not add new dependencies without a clear reason.

## Reporting Security Issues

Do not open public issues for security vulnerabilities. Follow the private reporting process in [SECURITY.md](SECURITY.md).
