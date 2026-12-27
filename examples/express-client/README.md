# Express Client Example

Minimal OpenID Connect client using standard libraries (`express`, `express-session`, and `openid-client`) with **no custom token-validation code**.

## 1. Register the Client in Autharis

Sign in at `http://localhost:3000/admin` and register a **public** client:

- **Name:** `Express Example`
- **Type:** `public`
- **Token endpoint auth method:** `none`
- **Redirect URIs:** `http://localhost:4000/callback`
- **Grant types:** `authorization_code`
- **Allowed scopes:** `openid`, `profile`, `email`
- **Require PKCE:** `true`

Copy the generated `clientId`.

## 2. Install & Run

```bash
cd examples/express-client
npm install
AUTHARIS_ISSUER=http://localhost:3000 \
BASE_URL=http://localhost:4000 \
CLIENT_ID=<your-client-id> \
SESSION_SECRET=<random-secret> \
npm start
```

On PowerShell:

```powershell
cd examples/express-client
npm install
$env:AUTHARIS_ISSUER="http://localhost:3000"
$env:BASE_URL="http://localhost:4000"
$env:CLIENT_ID="<your-client-id>"
$env:SESSION_SECRET="<random-secret>"
npm start
```

## 3. Verify

1. Open `http://localhost:4000` and click **Sign in**.
2. Sign in and consent on Autharis; you should see `Hello <your-email>`.
3. Replay the `/callback?...` URL from your browser history: the second authorization code exchange must fail.

> **Security note:** Server-side clients keep tokens off the browser and are safer for sensitive applications than browser SPAs storing tokens in browser storage.
