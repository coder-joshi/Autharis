# Express Client Example

Minimal OpenID Connect client using standard libraries (`express`, `express-session`, and `openid-client`) with **no custom token-validation code**.

## 1. Register the Client in Autharis

Sign in at `<AUTHARIS_ISSUER>/admin` (using whatever `AUTHARIS_ISSUER` is set to in your Autharis `.env`) and register a **public** client:

- **Name:** `Express Example`
- **Type:** `public`
- **Token endpoint auth method:** `none`
- **Redirect URIs:** `http://localhost:5000/callback` (must match `BASE_URL` + `/callback` exactly)
- **Grant types:** `authorization_code`
- **Allowed scopes:** `openid`, `profile`, `email`
- **Require PKCE:** `true`

Copy the generated `clientId`.

## 2. Install & Run

Use any free port for the example (this guide uses `5000`). Set `PORT` and `BASE_URL` to match, and set `AUTHARIS_ISSUER` to whatever `AUTHARIS_ISSUER` is in your Autharis `.env`.

Generate a `SESSION_SECRET` with:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

```bash
cd examples/express-client
npm install
AUTHARIS_ISSUER=<AUTHARIS_ISSUER-from-env> \
PORT=5000 \
BASE_URL=http://localhost:5000 \
CLIENT_ID=<your-client-id> \
SESSION_SECRET=<random-secret> \
npm start
```

On PowerShell:

```powershell
cd examples/express-client
npm install
$env:AUTHARIS_ISSUER="<AUTHARIS_ISSUER-from-env>"
$env:PORT="5000"
$env:BASE_URL="http://localhost:5000"
$env:CLIENT_ID="<your-client-id>"
$env:SESSION_SECRET="<random-secret>"
npm start
```

## 3. Verify

1. Open `http://localhost:5000` (your `BASE_URL`) and click **Sign in**.
2. Sign in and consent on Autharis; you should see `Hello <your-email>`.
3. Replay the `/callback?...` URL from your browser history: the second authorization code exchange must fail.

> **Security note:** Server-side clients keep tokens off the browser and are safer for sensitive applications than browser SPAs storing tokens in browser storage.
