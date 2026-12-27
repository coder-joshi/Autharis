/* global Buffer, URL, URLSearchParams, console, fetch, process */
import crypto from "node:crypto";
import http from "node:http";

const ISSUER = process.env.AUTHARIS_ISSUER ?? "http://localhost:3000";
const CLIENT_ID = process.env.CLIENT_ID;
const CLIENT_SECRET = process.env.CLIENT_SECRET;
const PORT = Number(process.env.PORT ?? 4000);
const REDIRECT_URI = process.env.REDIRECT_URI ?? `http://localhost:${PORT}/callback`;
const POST_LOGOUT_REDIRECT_URI =
  process.env.POST_LOGOUT_REDIRECT_URI ?? `http://localhost:${PORT}/`;
const SCOPES = process.env.SCOPES ?? "openid profile email";

if (!CLIENT_ID || !CLIENT_SECRET) {
  console.error("Set CLIENT_ID and CLIENT_SECRET environment variables before starting.");
  process.exit(1);
}

const sessions = new Map();
let cachedDiscovery = null;

function base64url(buffer) {
  return Buffer.from(buffer).toString("base64url");
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (ch) => {
    switch (ch) {
      case "&":
        return "&amp;";
      case "<":
        return "&lt;";
      case ">":
        return "&gt;";
      case '"':
        return "&quot;";
      case "'":
        return "&#39;";
      default:
        return ch;
    }
  });
}

function parseCookies(header) {
  const out = {};
  if (!header) return out;
  for (const part of header.split(";")) {
    const idx = part.indexOf("=");
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    out[key] = decodeURIComponent(val);
  }
  return out;
}

function getSession(req, res) {
  const cookies = parseCookies(req.headers.cookie);
  const sid = cookies.example_sid;
  if (sid && sessions.has(sid)) {
    return { sid, data: sessions.get(sid) };
  }
  const newSid = base64url(crypto.randomBytes(24));
  const data = {};
  sessions.set(newSid, data);
  res.setHeader("Set-Cookie", `example_sid=${newSid}; HttpOnly; SameSite=Lax; Path=/`);
  return { sid: newSid, data };
}

function sendHtml(res, status, title, body) {
  res.writeHead(status, { "Content-Type": "text/html; charset=utf-8" });
  res.end(
    `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${escapeHtml(title)}</title></head>` +
      `<body style="font-family:sans-serif;max-width:720px;margin:2rem auto;padding:0 1rem">${body}</body></html>`,
  );
}

async function discover() {
  if (cachedDiscovery) return cachedDiscovery;
  const res = await fetch(`${ISSUER}/.well-known/openid-configuration`);
  if (!res.ok) throw new Error(`Discovery failed: HTTP ${res.status}`);
  cachedDiscovery = await res.json();
  return cachedDiscovery;
}

async function verifyIdToken(idToken, expectedNonce, discovery) {
  const parts = idToken.split(".");
  if (parts.length !== 3) throw new Error("Malformed ID token");
  const [rawHeader, rawPayload, rawSig] = parts;
  const header = JSON.parse(Buffer.from(rawHeader, "base64url").toString("utf8"));
  const payload = JSON.parse(Buffer.from(rawPayload, "base64url").toString("utf8"));

  if (header.alg !== "RS256") throw new Error(`Unsupported alg: ${header.alg}`);

  const jwksRes = await fetch(discovery.jwks_uri);
  if (!jwksRes.ok) throw new Error(`JWKS fetch failed: HTTP ${jwksRes.status}`);
  const { keys } = await jwksRes.json();
  const jwk = keys.find((k) => k.kid === header.kid);
  if (!jwk) throw new Error(`Signing key not found for kid: ${header.kid}`);

  const publicKey = crypto.createPublicKey({ key: jwk, format: "jwk" });
  const ok = crypto.verify(
    "RSA-SHA256",
    Buffer.from(`${rawHeader}.${rawPayload}`),
    publicKey,
    Buffer.from(rawSig, "base64url"),
  );
  if (!ok) throw new Error("Invalid ID token signature");

  const now = Math.floor(Date.now() / 1000);
  if (payload.iss !== discovery.issuer) throw new Error("Invalid issuer");
  const audMatch = Array.isArray(payload.aud)
    ? payload.aud.includes(CLIENT_ID)
    : payload.aud === CLIENT_ID;
  if (!audMatch) throw new Error("Invalid audience");
  if (typeof payload.exp !== "number" || payload.exp < now - 30) {
    throw new Error("ID token expired");
  }
  if (expectedNonce && payload.nonce !== expectedNonce) {
    throw new Error("Invalid nonce");
  }
  return payload;
}

function basicAuthHeader() {
  const encoded = `${encodeURIComponent(CLIENT_ID)}:${encodeURIComponent(CLIENT_SECRET)}`;
  return `Basic ${Buffer.from(encoded).toString("base64")}`;
}

function safeEqual(a, b) {
  const ab = Buffer.from(a);
  const bb = Buffer.from(b);
  return ab.length === bb.length && crypto.timingSafeEqual(ab, bb);
}

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, `http://localhost:${PORT}`);
    const { data: session } = getSession(req, res);

    if (url.pathname === "/" && req.method === "GET") {
      if (!session.user) {
        return sendHtml(
          res,
          200,
          "Autharis Confidential Example",
          `<h1>Autharis Confidential Client Example</h1>` +
            `<p>Not signed in.</p><p><a href="/login">Sign in with Autharis</a></p>`,
        );
      }
      return sendHtml(
        res,
        200,
        "Signed in",
        `<h1>Signed in</h1>` +
          `<h2>ID token claims</h2><pre>${escapeHtml(JSON.stringify(session.idTokenClaims, null, 2))}</pre>` +
          `<h2>UserInfo response</h2><pre>${escapeHtml(JSON.stringify(session.user, null, 2))}</pre>` +
          `<p><a href="/logout">Sign out</a></p>`,
      );
    }

    if (url.pathname === "/login" && req.method === "GET") {
      const discovery = await discover();
      const state = base64url(crypto.randomBytes(16));
      const nonce = base64url(crypto.randomBytes(16));
      const codeVerifier = base64url(crypto.randomBytes(32));
      const codeChallenge = base64url(crypto.createHash("sha256").update(codeVerifier).digest());

      session.pending = { state, nonce, codeVerifier };

      const authUrl = new URL(discovery.authorization_endpoint);
      authUrl.searchParams.set("response_type", "code");
      authUrl.searchParams.set("client_id", CLIENT_ID);
      authUrl.searchParams.set("redirect_uri", REDIRECT_URI);
      authUrl.searchParams.set("scope", SCOPES);
      authUrl.searchParams.set("state", state);
      authUrl.searchParams.set("nonce", nonce);
      authUrl.searchParams.set("code_challenge", codeChallenge);
      authUrl.searchParams.set("code_challenge_method", "S256");

      res.writeHead(302, { Location: authUrl.toString() });
      return res.end();
    }

    if (url.pathname === "/callback" && req.method === "GET") {
      const discovery = await discover();
      const err = url.searchParams.get("error");
      if (err) {
        const desc = url.searchParams.get("error_description") ?? "";
        return sendHtml(
          res,
          400,
          "Sign-in error",
          `<h1>Sign-in error</h1><p>${escapeHtml(err)}: ${escapeHtml(desc)}</p><a href="/">Home</a>`,
        );
      }

      const iss = url.searchParams.get("iss");
      if (iss && iss !== discovery.issuer) {
        throw new Error("Callback issuer mismatch");
      }

      const state = url.searchParams.get("state") ?? "";
      const code = url.searchParams.get("code");
      const pending = session.pending;
      delete session.pending;

      if (!pending || !code || !safeEqual(state, pending.state)) {
        return sendHtml(
          res,
          400,
          "Invalid callback",
          `<h1>Invalid callback</h1><p>State mismatch or missing authorization code.</p><a href="/">Home</a>`,
        );
      }

      const tokenRes = await fetch(discovery.token_endpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded",
          Authorization: basicAuthHeader(),
        },
        body: new URLSearchParams({
          grant_type: "authorization_code",
          code,
          redirect_uri: REDIRECT_URI,
          code_verifier: pending.codeVerifier,
        }),
      });
      if (!tokenRes.ok) {
        const text = await tokenRes.text();
        throw new Error(`Token exchange failed (${tokenRes.status}): ${text}`);
      }
      const tokens = await tokenRes.json();
      const idTokenClaims = await verifyIdToken(tokens.id_token, pending.nonce, discovery);

      const userinfoRes = await fetch(discovery.userinfo_endpoint, {
        headers: { Authorization: `Bearer ${tokens.access_token}` },
      });
      if (!userinfoRes.ok) {
        throw new Error(`UserInfo failed: HTTP ${userinfoRes.status}`);
      }
      const user = await userinfoRes.json();

      session.idToken = tokens.id_token;
      session.accessToken = tokens.access_token;
      session.refreshToken = tokens.refresh_token;
      session.idTokenClaims = idTokenClaims;
      session.user = user;

      res.writeHead(302, { Location: "/" });
      return res.end();
    }

    if (url.pathname === "/logout" && req.method === "GET") {
      const discovery = await discover();
      const tokenToRevoke = session.refreshToken ?? session.accessToken;
      if (tokenToRevoke && discovery.revocation_endpoint) {
        await fetch(discovery.revocation_endpoint, {
          method: "POST",
          headers: {
            "Content-Type": "application/x-www-form-urlencoded",
            Authorization: basicAuthHeader(),
          },
          body: new URLSearchParams({ token: tokenToRevoke }),
        });
      }
      const idTokenHint = session.idToken;
      for (const key of Object.keys(session)) delete session[key];

      if (discovery.end_session_endpoint) {
        const logoutUrl = new URL(discovery.end_session_endpoint);
        logoutUrl.searchParams.set("client_id", CLIENT_ID);
        logoutUrl.searchParams.set("post_logout_redirect_uri", POST_LOGOUT_REDIRECT_URI);
        if (idTokenHint) logoutUrl.searchParams.set("id_token_hint", idTokenHint);
        res.writeHead(302, { Location: logoutUrl.toString() });
        return res.end();
      }
      res.writeHead(302, { Location: "/" });
      return res.end();
    }

    sendHtml(res, 404, "Not found", `<h1>Not found</h1><a href="/">Home</a>`);
  } catch (err) {
    console.error(err);
    sendHtml(
      res,
      500,
      "Error",
      `<h1>Error</h1><pre>${escapeHtml(err instanceof Error ? err.message : String(err))}</pre><a href="/">Home</a>`,
    );
  }
});

server.listen(PORT, "127.0.0.1", () => {
  console.log(`Confidential client example running at http://localhost:${PORT}`);
});
