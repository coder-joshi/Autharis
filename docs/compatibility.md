# Compatibility Policy

This document defines what Autharis treats as stable across releases and how breaking changes and security fixes are handled.

## Versioning

Autharis follows [Semantic Versioning](https://semver.org/spec/v2.0.0.html):

- **Below `1.0.0` (pre-release):** A minor version (`0.x.0`) may include breaking changes. Every breaking change is called out in [CHANGELOG.md](../CHANGELOG.md) with upgrade notes.
- **At `1.0.0` and above:** Breaking changes require a major version bump.

> **Note:** `package.json` currently lists `1.0.0` from project scaffolding. Check the git tag version when tagging the first release (the guide recommends starting at `v0.1.0` while pre-production criteria remain open).

## Stable Surface

The following are considered the public contract:

1. **OIDC and OAuth 2.0 endpoints and documented behavior** (`/.well-known/openid-configuration`, `/jwks`, `/authorize`, `/consent`, `/token`, `/userinfo`, `/revoke`, `/logout`). See [api-reference.md](./api-reference.md).
2. **Environment variable names and semantics** documented in [configuration.md](./configuration.md).
3. **Forward-only database migrations** in `drizzle/`. Prefer expand-then-contract migrations so a previous image can continue running against the new schema during rollout.

## Unstable / Internal Surface

- The **admin API** (`/admin/api/*`) and **admin dashboard** (`/admin`) are **not** a public API until explicitly documented as stable. Breaking changes may occur between releases.
- Internal module paths, service signatures, and database table layouts outside documented migrations.

## Security Fixes

- While below `1.0.0`, only the **latest minor release** receives security fixes.
- Security advisories are published through GitHub Security Advisories, and fixes are described in [CHANGELOG.md](../CHANGELOG.md).
- To report a vulnerability privately, see [SECURITY.md](../SECURITY.md).
