# Public SPA Example

A minimal, zero-dependency browser SPA demonstrating OpenID Connect with Autharis:

- Authorization Code Flow with PKCE (`S256`) using the Web Crypto API
- `token_endpoint_auth_method: "none"` (public client, no secret)
- `state`, `nonce`, and `iss` (RFC 9207) validation
- ID token `RS256` signature verification against `/jwks` using Web Crypto
- Calling `/userinfo` and `/revoke` using Autharis's registered-origin CORS support

## 1. Register the Client in Autharis

Sign in at `http://localhost:3000/admin` and create a client:

- **Name:** `Public SPA Example`
- **Type:** `public`
- **Token endpoint auth method:** `none`
- **Redirect URIs:** `http://localhost:5173/callback`
- **Grant types:** `authorization_code`
- **Allowed scopes:** `openid`, `profile`, `email`
- **Require PKCE:** `true`

Copy the generated `clientId`.

## 2. Run the Example

No `npm install` is required. From the repository root:

```bash
node examples/public-spa/server.mjs
```

Open `http://localhost:5173`, paste your `clientId`, and click **Sign in with Autharis**.

> **Note:** Setting `PORT` (e.g. `PORT=8080 node examples/public-spa/server.mjs`) changes the local port; update your client's registered redirect URI accordingly.
