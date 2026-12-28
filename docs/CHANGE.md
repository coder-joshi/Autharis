# Change: Redirect `GET /` to `/account`

## Classification

**BACKEND** (HTTP routing only — no data model, schema, or permission changes).

## Goal

Add `GET /` returning a `303` redirect to `/account`, so logged-out users are redirected onward to `/login` by `requireSession`.

## Doc Edits Planned

- `docs/api-reference.md`: Add a row for `GET /` under **User Authentication Pages**.
- Note: `docs/RULES.md`, `FEATURES.md`, `TOKENS.md`, `WIREFRAMES.md`, `COPY.md`, `HERO.md`, `VISION.md` do not exist in this repo (only root `SECURITY.md` exists, and no security policy change is needed).

## Files Allowed to Edit

- `docs/CHANGE.md` (this plan)
- `docs/api-reference.md`
- `apps/server/src/modules/authentication/session.routes.ts`
- `tests/integration/session.test.ts`

## Files NOT to Touch

- `apps/server/src/app.ts`
- `apps/server/src/modules/sessions/session.middleware.ts`
- `apps/server/src/middleware/*`
- `apps/server/src/infrastructure/*`
- `drizzle/*` and database schema files
- `apps/dashboard/*`
- Any other route or test file

## Blast Radius

- `createSessionRouter` in `apps/server/src/modules/authentication/session.routes.ts` is mounted once in `apps/server/src/app.ts` at `/` (line 46).
- Adding `r.get("/")` only matches exact `GET /` (and `HEAD /` in Express). Previously `GET /` fell through to `notFoundHandler` (`404 { "error": "not_found" }`).
- Existing routes (`/login`, `/account`, `/health`, `/ready`, `/admin`, OAuth/OIDC endpoints) are unaffected.

## Backend / Data Details

- **Migration plan:** None (no schema or data change).
- **New permissions rows:** None (`GET /` is public and delegates auth to `/account`'s existing `requireSession` middleware).
- **New denial tests:** Logged-out `GET /` -> `303 /account` -> `303 /login` (covered in acceptance tests below).

## Failure States & Edge Cases

- **No session cookie:** `GET /` returns `303` with `Location: /account`; following that redirect hits `requireSession` and returns `303` with `Location: /login`.
- **Invalid/expired/revoked session cookie:** `loadSession` clears the cookie and leaves `req.auth` undefined; same flow as logged-out (`303 /account` -> `303 /login`).
- **Valid session cookie:** `GET /` returns `303` with `Location: /account`; following it returns `200` with the Account page.
- **Query string on `/` (e.g. `/?foo=bar`):** Still `303` to `/account` (no open redirect; target is hardcoded).
- **Non-GET methods (e.g. `POST /`):** Still fall through to `404` `not_found`.

## Acceptance Tests

In `tests/integration/session.test.ts`:

1. **Logged-out `GET /`:** returns `303` with `Location: /account`; following it to `/account` returns `303` with `Location: /login`.
2. **Logged-in `GET /`:** returns `303` with `Location: /account`; following it to `/account` returns `200` containing the signed-in user's email.

## Rollback

Revert the single commit on `change/root-redirect` (or remove the `r.get("/")` handler, its two tests, and the `docs/api-reference.md` row).
