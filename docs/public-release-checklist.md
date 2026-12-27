# Public Repository & Release Checklist

Use this checklist before making the repository public or tagging a release.

## 1. Secret & History Hygiene

- [ ] Run `gitleaks` over the full git history with zero findings:
  ```bash
  gitleaks detect --source . --verbose
  ```
  (Or confirm the `secrets` job in `.github/workflows/security.yml` passes with `fetch-depth: 0`.)
- [ ] Confirm no `.pem`, `.env` (except `.env.example`), `.keys/`, `keys/`, or `*.dump` files exist in git history:
  ```bash
  git log --all --full-history --stat -- "*.pem" "*.env" "*.env.*" "*.dump" ".keys/*" "keys/*"
  ```
- [ ] Rotate any credential that was ever accidentally exposed (removing a commit is not enough).

## 2. Repository Files & Accuracy

- [x] `LICENSE` is present (MIT).
- [x] `SECURITY.md` is present with private vulnerability reporting instructions.
- [x] `CONTRIBUTING.md` is present.
- [x] `CHANGELOG.md` is present (currently `[Unreleased]`).
- [x] `README.md` feature status column only marks items `Implemented and tested` when backed by passing tests.
- [x] `README.md` does **not** claim OpenID Connect certification or conformance.
- [x] `docs/conformance.md` explicitly states **Not yet run.**
- [x] All Docker runtime container commands in docs use `node dist/...` (no `npm`, `npx`, or `corepack`).
- [x] Example apps exist under `examples/` and run with zero extra dependencies.

## 3. GitHub Repository Settings (Manual)

- [ ] Enable **Private vulnerability reporting** in GitHub Security settings (matches `SECURITY.md`).
- [ ] Enable **Secret scanning** and **Push protection**.
- [ ] Enable **Dependabot alerts** and security updates (`.github/dependabot.yml` is already configured).
- [ ] Confirm **CodeQL** (`.github/workflows/security.yml`) runs green on `main`.
- [ ] Configure branch protection on `main`: require PRs, require CI (`check`, `audit`, `build-and-scan`, `codeql`, `secrets`) to pass, disallow force-pushes.
- [ ] Review repository description, topics, and license badge.

## 4. Pre-Release & Release Steps (Manual)

- [ ] Run the full validation suite locally (`npm run validate` and `npm run dashboard:build`).
- [ ] Run both example apps manually against a live Autharis instance (sign in, consent, verify claims, revoke, sign out).
- [ ] Decide the first release version (`package.json` is currently `1.0.0`; consider `0.1.0` if tagging a pre-release while [production-readiness.md](./production-readiness.md) items remain open).
- [ ] Update `CHANGELOG.md` with the release version and date.
- [ ] Push commits to GitHub and merge PR into `main`.
- [ ] Create and push the tag manually (triggers `.github/workflows/release.yml` to build and create a **draft** GitHub Release):
  ```bash
  git tag -a v0.1.0 -m "v0.1.0"
  git push origin v0.1.0
  ```
- [ ] Review the draft GitHub Release notes and publish manually when ready.
- [ ] Flip the repository visibility from **Private** to **Public** in GitHub Settings.
- [ ] If publishing packages or container images in the future, configure provenance/OIDC publishing separately.
