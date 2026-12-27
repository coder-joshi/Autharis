# Confidential Client Example

A minimal, zero-dependency Node.js (22+) web app demonstrating OpenID Connect with Autharis:

- Authorization Code Flow with PKCE (`S256`)
- `client_secret_basic` authentication at `/token` and `/revoke`
- `state`, `nonce`, and `iss` (RFC 9207) validation
- ID token `RS256` signature verification against `/jwks` using `node:crypto`
- Fetching claims from `/userinfo`
- Token revocation and RP-initiated logout via `/logout`

## 1. Register the Client in Autharis

Sign in at `http://localhost:3000/admin` and create a client:

- **Name:** `Confidential Example`
- **Type:** `confidential`
- **Token endpoint auth method:** `client_secret_basic`
- **Redirect URIs:** `http://localhost:4000/callback`
- **Post-logout redirect URIs:** `http://localhost:4000/`
- **Grant types:** `authorization_code` (add `refresh_token` if you request `offline_access`)
- **Allowed scopes:** `openid`, `profile`, `email`
- **Require PKCE:** `true`

Copy the generated `clientId` and one-time `clientSecret`.

## 2. Run the Example

No `npm install` is required. From this directory (or repo root):

```bash
AUTHARIS_ISSUER=http://localhost:3000 \
CLIENT_ID=<your-client-id> \
CLIENT_SECRET=<your-client-secret> \
node examples/confidential-client/server.mjs
```

On PowerShell:

```powershell
$env:AUTHARIS_ISSUER="http://localhost:3000"
$env:CLIENT_ID="<your-client-id>"
$env:CLIENT_SECRET="<your-client-secret>"
node examples/confidential-client/server.mjs
```

Open `http://localhost:4000` and click **Sign in with Autharis**.

## Environment Variables

| Variable                   | Default                            | Description                               |
| -------------------------- | ---------------------------------- | ----------------------------------------- |
| `AUTHARIS_ISSUER`          | `http://localhost:3000`            | Exact Autharis origin (no trailing slash) |
| `CLIENT_ID`                | required                           | Registered client ID                      |
| `CLIENT_SECRET`            | required                           | Registered client secret                  |
| `PORT`                     | `4000`                             | Local port to bind                        |
| `REDIRECT_URI`             | `http://localhost:<PORT>/callback` | Registered callback URL                   |
| `POST_LOGOUT_REDIRECT_URI` | `http://localhost:<PORT>/`         | Registered post-logout URL                |
| `SCOPES`                   | `openid profile email`             | Space-separated scopes                    |
