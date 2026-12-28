/* global URL, console, process */
import express from "express";
import session from "express-session";
import * as client from "openid-client";

const issuer = new URL(process.env.AUTHARIS_ISSUER ?? "http://localhost:3000");
const base = process.env.BASE_URL ?? "http://localhost:4000";
const port = Number(process.env.PORT ?? new URL(base).port) || 4000;
const redirectUri = `${base}/callback`;

if (!process.env.CLIENT_ID) {
  console.error("CLIENT_ID environment variable is required.");
  process.exit(1);
}
if (!process.env.SESSION_SECRET) {
  console.error("SESSION_SECRET environment variable is required.");
  process.exit(1);
}

// Public client: no secret, PKCE (S256) protects the authorization code.
// Register http://localhost:4000/callback in the Autharis dashboard first.
const config = await client.discovery(issuer, process.env.CLIENT_ID, undefined, client.None(), {
  execute: issuer.protocol === "http:" ? [client.allowInsecureRequests] : [],
});

const app = express();
app.use(
  session({
    secret: process.env.SESSION_SECRET,
    resave: false,
    saveUninitialized: false,
    cookie: {
      httpOnly: true,
      sameSite: "lax",
      secure: new URL(base).protocol === "https:",
    },
  }),
);

const authHits = new Map();
const AUTH_WINDOW_MS = 60_000;
const AUTH_LIMIT = 30;

function limitAuth(req, res, next) {
  const now = Date.now();
  const key = req.ip ?? "unknown";
  const entry = authHits.get(key);
  if (!entry || now >= entry.resetAt) {
    if (authHits.size > 1000) {
      for (const [k, v] of authHits) {
        if (now >= v.resetAt) authHits.delete(k);
      }
    }
    authHits.set(key, { count: 1, resetAt: now + AUTH_WINDOW_MS });
    next();
    return;
  }
  entry.count += 1;
  if (entry.count > AUTH_LIMIT) {
    res.status(429).send("Too many requests");
    return;
  }
  next();
}

app.get("/login", limitAuth, async (req, res) => {
  const verifier = client.randomPKCECodeVerifier();
  const state = client.randomState();
  const nonce = client.randomNonce();
  req.session.oidc = { verifier, state, nonce };

  const url = client.buildAuthorizationUrl(config, {
    redirect_uri: redirectUri,
    scope: "openid profile email",
    code_challenge: await client.calculatePKCECodeChallenge(verifier),
    code_challenge_method: "S256",
    state,
    nonce,
  });
  res.redirect(url.href);
});

app.get("/callback", limitAuth, async (req, res) => {
  const saved = req.session.oidc;
  if (!saved) {
    res.status(400).send("No sign-in in progress");
    return;
  }

  // openid-client validates state, nonce, iss, ID token signature, issuer, audience, and expiry.
  const tokens = await client.authorizationCodeGrant(config, new URL(`${base}${req.originalUrl}`), {
    pkceCodeVerifier: saved.verifier,
    expectedState: saved.state,
    expectedNonce: saved.nonce,
    idTokenExpected: true,
  });
  const claims = tokens.claims();
  const info = await client.fetchUserInfo(config, tokens.access_token, claims.sub);

  req.session.user = { sub: claims.sub, email: info.email };
  req.session.idToken = tokens.id_token;
  delete req.session.oidc;
  res.redirect("/");
});

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}

app.get("/", (req, res) => {
  if (!req.session.user) {
    res.send('<a href="/login">Sign in</a>');
    return;
  }
  res.send(`Hello ${escapeHtml(req.session.user.email ?? req.session.user.sub)}`);
});

app.listen(port, () => {
  console.log(`Express client example running at ${base}`);
});
