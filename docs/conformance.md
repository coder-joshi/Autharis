# OpenID Connect Conformance Record

Status: **Run against local Autharis (Basic OP profile, plan `zX1mvKAqCBQxo`, suite `5.3.6`): 21 passed, 5 warning, 4 review, 5 skipped, 0 failed. Not certified.**

> A green run on the supported subset is interoperability evidence, not OpenID Connect certification. Do not claim certification in the README.

## Test Plan

- **Suite:** OpenID Foundation conformance suite (`https://certification.openid.net`, version `5.3.6`)
- **Plan:** OpenID Connect Core: Basic Certification Profile Authorization server test (`zX1mvKAqCBQxo`)
- **Variant:** `server_metadata=discovery`, `client_registration=static_client`
- **Callback URI pattern:** `https://www.certification.openid.net/test/a/<alias>/callback`
- **Date:** `2026-12-28`

## Pre-run Configuration (test instance only)

- Expose a development instance over HTTPS (for example Cloudflare Tunnel or ngrok) and set `AUTHARIS_ISSUER` to that exact HTTPS origin (no trailing slash).
- Register the clients requested by the plan as **confidential** with `requirePkce` disabled **only on the test instance** (the Basic plan does not send PKCE). Production must keep `requirePkce` enabled for every client.
- Record every failure or skip below with either `unsupported by design` or `bug, fixed in commit <sha>`.

## Results

Summary: **35 tests** — **21 passed**, **5 warning**, **4 review**, **5 skipped**, **0 failed**.

| Module                                                                         | Finding                                                                                                                                                                                                                                         | Status                          | Date       |
| ------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------- | ---------- |
| `oidcc-ensure-post-request-succeeds`                                           | Authorization endpoint previously returned `404` for `POST`. Added `POST /authorize` validating `application/x-www-form-urlencoded` and the 32 KB body limit, then 303-redirecting into `GET /authorize`. Passed on re-run (`Am1gNcIdO8k7sdl`). | bug, fixed in commit `58de6fb`  | 2026-12-28 |
| `oidcc-prompt-none-not-logged-in`                                              | Initial run failed with `code=` returned because the browser still had an active session cookie. Passed after clearing cookies (`CBJXsCH0ug635Q1`).                                                                                             | passed on re-run                | 2026-12-28 |
| `oidcc-codereuse-30seconds`                                                    | Replaying a used code returns HTTP `400` `invalid_grant` and revokes issued tokens (RFC 6749 4.1.2). Passed (`55sbbtvFRu4vqII`).                                                                                                                | passed                          | 2026-12-28 |
| `oidcc-alternate-happy-flow` (`KipO14rLpyzsJvf`)                               | Warning: `email` claim returned in `id_token` when `scope=email` (deliberate design choice, allowed by OIDC Core 5.4).                                                                                                                          | warning (by design)             | 2026-12-28 |
| `oidcc-scope-email` (`l7nq0njxXIBtskK`)                                        | Warning: `email` claim returned in `id_token` when `scope=email` (deliberate design choice, allowed by OIDC Core 5.4).                                                                                                                          | warning (by design)             | 2026-12-28 |
| `oidcc-claims-essential` (`VYCDmodeckgTJuC`)                                   | Warning: `name` not found in `/userinfo` (`claims` parameter unsupported by design).                                                                                                                                                            | warning (unsupported by design) | 2026-12-28 |
| `oidcc-ensure-request-with-acr-values-succeeds` (`l8fCPDQR4qB5SoT`)            | Warning: `acr` claim not returned when `acr_values` requested (`acr_values` unsupported by design).                                                                                                                                             | warning (unsupported by design) | 2026-12-28 |
| `oidcc-scope-profile` (`Rj0jAvUGvDBOQsS`)                                      | Warning: `/userinfo` returns only `sub`, `name` (when set), and `updated_at` for `scope=profile`.                                                                                                                                               | warning (unsupported by design) | 2026-12-28 |
| `oidcc-ensure-registered-redirect-uri` (`PinC24MDKlqUym0`)                     | Manual review required by suite: redirect URI error page screenshot (`ExpectRedirectUriErrorPage`).                                                                                                                                             | review                          | 2026-12-28 |
| `oidcc-ensure-request-object-with-redirect-uri` (`1VZVMUMlrbrB4PF`)            | Manual review required by suite: redirect URI error page screenshot (`ExpectRedirectUriErrorPage`).                                                                                                                                             | review                          | 2026-12-28 |
| `oidcc-max-age-1` (`WOZFE0elYZwAZHp`)                                          | Manual review required by suite: second login page screenshot (`ExpectSecondLoginPage`).                                                                                                                                                        | review                          | 2026-12-28 |
| `oidcc-prompt-login` (`2Jqsu58Pb9YrreW`)                                       | Manual review required by suite: second login page screenshot (`ExpectSecondLoginPage`).                                                                                                                                                        | review                          | 2026-12-28 |
| `oidcc-refresh-token` (`DqzngPHI27CGfhw`)                                      | Skipped: no refresh token issued (test client did not have `offline_access` enabled).                                                                                                                                                           | skipped (test config)           | 2026-12-28 |
| `oidcc-scope-address` (`rUOHTV0VcHRl4Bz`)                                      | Skipped: `address` not advertised in `scopes_supported`.                                                                                                                                                                                        | unsupported by design           | 2026-12-28 |
| `oidcc-scope-all` (`RpLzbB2T1221WDd`)                                          | Skipped: discovery does not advertise `address` or `phone`.                                                                                                                                                                                     | unsupported by design           | 2026-12-28 |
| `oidcc-scope-phone` (`fwW2niHlxDys2CN`)                                        | Skipped: `phone` not advertised in `scopes_supported`.                                                                                                                                                                                          | unsupported by design           | 2026-12-28 |
| `oidcc-unsigned-request-object-supported-correctly-or-rejected-as-unsupported` | Skipped: authorization endpoint rejected unsigned request object with `request_not_supported` (`request_parameter_supported: false`, `kmpnRwvQuayTocD`).                                                                                        | unsupported by design           | 2026-12-28 |

### Passed Modules (21)

`oidcc-claims-locales`, `oidcc-codereuse`, `oidcc-codereuse-30seconds`, `oidcc-display-page`, `oidcc-display-popup`, `oidcc-ensure-post-request-succeeds`, `oidcc-ensure-request-with-unknown-parameter-succeeds`, `oidcc-ensure-request-with-valid-pkce-succeeds`, `oidcc-ensure-request-without-nonce-succeeds-for-code-flow`, `oidcc-id-token-hint`, `oidcc-login-hint`, `oidcc-max-age-10000`, `oidcc-prompt-none-logged-in`, `oidcc-prompt-none-not-logged-in`, `oidcc-response-type-missing`, `oidcc-server`, `oidcc-server-client-secret-post`, `oidcc-ui-locales`, `oidcc-userinfo-get`, `oidcc-userinfo-post-body`, `oidcc-userinfo-post-header`.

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
