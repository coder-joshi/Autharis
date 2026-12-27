# Public Repository & Release Checklist

Before announcing Autharis or making the repository public, verify every item from Step 21.4.

## 1. README & Documentation Accuracy

- [x] `README.md` has a prominent **"pre-release, not production ready"** notice.
- [x] `README.md` feature status column only marks items `Implemented and tested` when backed by a passing test (`Partial` or `Planned` otherwise).
- [x] `README.md` includes the **Known limitations** list from [threat-model.md](./threat-model.md).
- [x] `README.md` does **not** claim OpenID Connect certification or conformance.
- [x] `docs/conformance.md` explicitly states **Not yet run.**
- [x] `docs/production-readiness.md` is current.
- [x] `docs/compatibility.md` documents the stable vs. internal surface and versioning policy.
- [x] All Docker runtime container commands in docs use `node dist/...` (no `npm`, `npx`, or `corepack`).

## 2. Repository Files & Security Settings

- [x] `LICENSE` is present (MIT).
- [x] `SECURITY.md` is present with private vulnerability reporting instructions.
- [x] `CONTRIBUTING.md` is present.
- [x] `CHANGELOG.md` is present (Keep a Changelog format, upgrade notes section).
- [ ] Issue templates exist under `.github/ISSUE_TEMPLATE/`.
- [ ] **Private vulnerability reporting** is enabled in GitHub Security settings (matches `SECURITY.md`).
- [ ] **Secret scanning** and **Push protection** are enabled.
- [ ] **Dependabot alerts** and security updates are enabled (`.github/dependabot.yml` is already configured).
- [ ] Branch protection is configured on `main` (require PRs and required status checks).

## 3. Secret & History Hygiene

- [ ] Run `gitleaks detect --source . --verbose` over the full git history with zero findings (or verify the `secrets` job in `.github/workflows/security.yml` passes with `fetch-depth: 0`).
- [x] Verified no `.pem`, `.env`, `.keys/`, `keys/`, or `*.dump` files exist in git history (`git log --all --full-history --stat -- "*.pem" "*.env" "*.dump" ".keys/*" "keys/*"` returned empty).
- [ ] Rotate any credential that was ever accidentally exposed.

## 4. CI, Scanning & Rehearsals (Manual)

- [ ] CI (`check`, `audit`), CodeQL (`codeql`), secret scanning (`secrets`), and Docker Trivy scan (`build-and-scan`) are all green on `main`.
- [ ] A clean-install run (Step 20.8) succeeded using only [deployment.md](./deployment.md).
- [ ] An upgrade run from the previous tag succeeded using only [operations.md](./operations.md).
- [ ] Example app under `examples/express-client/` verified against a live Autharis instance (including replaying the callback URL to confirm the second code exchange fails).

## 5. Tag & Publish (Manual)

- [ ] Decide the release tag (`v0.1.0` recommended while pre-production criteria remain open; note `package.json` currently reads `1.0.0`).
- [ ] Update `CHANGELOG.md` with the release version, date, and upgrade notes (naming any new migrations or env vars).
- [ ] Push commits and merge PR into `main`.
- [ ] Tag `v0.1.0` and push to trigger `.github/workflows/release.yml` (publishes lowercase image to GHCR via `docker/metadata-action` and creates the GitHub Release with generated notes):
  ```bash
  git tag -a v0.1.0 -m "v0.1.0"
  git push origin v0.1.0
  ```
- [ ] Review the published GitHub Release and GHCR package visibility.
- [ ] Switch the repository visibility from **Private** to **Public** in GitHub Settings.
