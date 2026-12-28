# OpenID Connect Conformance Record

Status: **Run against local Autharis (Basic OP profile); fixes pending re-run. Not certified.**

> A green run on the supported subset is interoperability evidence, not OpenID Connect certification. Do not claim certification in the README.

## Test Plan

- **Suite:** OpenID Foundation conformance suite (`https://certification.openid.net`)
- **Plan:** OpenID Connect Core: Basic Certification Profile Authorization server test
- **Callback URI pattern:** `https://www.certification.openid.net/test/a/<alias>/callback`

## Pre-run Configuration (test instance only)

- Expose a development instance over HTTPS (for example Cloudflare Tunnel or ngrok) and set `AUTHARIS_ISSUER` to that exact HTTPS origin (no trailing slash).
- Register the clients requested by the plan as **confidential** with `requirePkce` disabled **only on the test instance** (the Basic plan does not send PKCE). Production must keep `requirePkce` enabled for every client.
- Record every failure or skip below with either `unsupported by design` or `bug, fixed in commit <sha>`.

## Results

| Module                                      | Finding                                                                                                                                                                                                                                                                                                             | Status                         | Date       |
| ------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------ | ---------- |
| `oidcc-ensure-post-request-succeeds`        | Authorization endpoint only accepted `GET` and returned `404` for `POST`. Added `POST /authorize` validating `application/x-www-form-urlencoded` and the 32 KB body limit, then 303-redirecting into `GET /authorize`.                                                                                              | bug, fixed in commit `58de6fb` | 2026-12-28 |
| `oidcc-prompt-login`                        | No pending authorization request is stored server-side; `return_to` is carried statelessly through `/login`. Two sequential `/authorize` requests with different `state`/`nonce` (second with `prompt=login`) passed in `tests/security/authorization-request.test.ts` (commit `8f00d5c`). Re-run suite to confirm. | not reproduced                 | 2026-12-28 |
| `oidcc-max-age-1`                           | Two sequential `/authorize` requests with `max_age=1` after waiting 1.1 s passed in `tests/security/authorization-request.test.ts` (commit `8f00d5c`). Note: `max_age` is not stripped after re-login, so slow consent (>1 s) or `max_age=0` can redirect back to `/login`. Re-run suite to confirm.                | not reproduced                 | 2026-12-28 |
| `oidcc-prompt-none-not-logged-in`           | With no session cookie, `GET /authorize` with `prompt=none` redirects `302` to `redirect_uri` with `error=login_required` and original `state`, with no login page or `code` (commit `95ae740`). Likely the suite run still had an active session cookie. Re-run suite logged out.                                  | not reproduced                 | 2026-12-28 |
| `oidcc-codereuse-30seconds`                 | Replaying a used code returns HTTP `400` `invalid_grant` and revokes both issued access and refresh tokens (RFC 6749 4.1.2). Covered by `tests/security/token-lifecycle.test.ts` and `tests/integration/userinfo.test.ts`. Re-run suite to confirm.                                                                 | not reproduced                 | 2026-12-28 |
| Discovery `acr_values`                      | Discovery does not advertise `acr_values_supported`.                                                                                                                                                                                                                                                                | unsupported by design          | 2026-12-28 |
| Request objects (`request` / `request_uri`) | Discovery sets `request_parameter_supported: false` and `request_uri_parameter_supported: false`; `/authorize` rejects both parameters.                                                                                                                                                                             | unsupported by design          | 2026-12-28 |
| `claims` parameter                          | Discovery sets `claims_parameter_supported: false`.                                                                                                                                                                                                                                                                 | unsupported by design          | 2026-12-28 |
| `/userinfo` (`scope=profile`)               | Returns only `sub`, `name` (when set), and `updated_at` for `scope=profile`.                                                                                                                                                                                                                                        | unsupported by design          | 2026-12-28 |

## Design Choices

- When `scope=email` is granted, `email` and `email_verified` claims are included in the ID token as well as `/userinfo`. This is allowed by OIDC Core 5.4 and noted here as a deliberate design choice.

## Expected Unsupported Modules (by design)

Autharis deliberately does not implement the following (see [architecture.md](architecture.md) and [decisions/0002-oidc-profile.md](decisions/0002-oidc-profile.md)):

- `acr_values` (`acr_values_supported` not advertised)
- Request objects (`request` / `request_uri`; `request_parameter_supported: false`, `request_uri_parameter_supported: false`)
- `claims` parameter (`claims_parameter_supported: false`)
- Full `profile` claim set on `/userinfo` (returns `sub`, `name`, and `updated_at` only)
- `prompt=select_account` UI
- Implicit and hybrid flows
- Dynamic client registration
