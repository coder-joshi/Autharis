# OpenID Connect Conformance Record

Status: **Not yet run.** No conformance test results are recorded here yet.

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

| Date  | Plan / Module | Status    | Reason / Notes               |
| ----- | ------------- | --------- | ---------------------------- |
| _TBD_ | _Not yet run_ | _Pending_ | _Run manually per Step 19.7_ |

## Expected Unsupported Modules (by design)

Autharis deliberately does not implement the following (see [architecture.md](architecture.md) and [decisions/0002-oidc-profile.md](decisions/0002-oidc-profile.md)):

- Request objects (`request` / `request_uri`)
- `claims` parameter
- `prompt=select_account` UI
- Implicit and hybrid flows
- Dynamic client registration
