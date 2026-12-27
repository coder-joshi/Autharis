# Quick Start

Get Autharis running locally or in Docker, apply migrations, and create the first administrator.

> **Note:** Autharis is pre-release and not production-ready. See [production-readiness.md](../production-readiness.md). OpenID Connect conformance testing has **not yet been run** — see [conformance.md](../conformance.md).

## Option A: Local Development

### Prerequisites

- Node.js 22+ and npm
- PostgreSQL 17+ (or Docker Compose for the database)
- Bash and OpenSSL (Git Bash on Windows)

### 1. Install dependencies

```bash
git clone https://github.com/coder-joshi/Autharis.git
cd Autharis
npm install
npm --prefix apps/dashboard install
```

### 2. Configure environment and signing key

```bash
cp .env.example .env
./scripts/generate-signing-key.sh
```

Update `.env`:

- `POSTGRES_PASSWORD` — strong random hex string (`openssl rand -hex 16`)
- `DATABASE_URL` — PostgreSQL connection string for development
- `TEST_DATABASE_URL` — dedicated test database whose name ends in `_test`
- `AUTHARIS_ISSUER` — `http://localhost:3000` (origin only, no trailing slash)
- `AUTHARIS_SIGNING_KEY_PATH` — path printed by `generate-signing-key.sh`

Never commit `.env` or `.pem` files.

### 3. Start PostgreSQL and migrate

```bash
docker compose up -d db
npm run db:migrate
```

### 4. Bootstrap the first administrator

```bash
npm run admin:create -- you@example.com
```

Open the printed one-time password-setup link (valid for 30 minutes) in your browser and set a password.

### 5. Build the dashboard and start Autharis

```bash
npm run dashboard:build
npm run dev
```

Verify:

```bash
curl -fsS http://localhost:3000/ready
curl -fsS http://localhost:3000/.well-known/openid-configuration
```

Sign in to the admin dashboard at `http://localhost:3000/admin`.

## Option B: Docker Compose (Production-style)

The runtime Docker image intentionally removes `npm`, `npx`, and `corepack`. Run every container command with `node dist/...`.

```bash
C="docker compose --env-file .env.production -f docker-compose.prod.yml"
$C build
$C up -d db
$C run --rm autharis node dist/infrastructure/database/migrate-cli.js
$C up -d autharis
$C run --rm autharis node dist/cli/create-admin.js you@example.com
```

For full reverse-proxy, TLS, signing-key permissions (`10001:10001`, `chmod 400`), backup, and cleanup setup, see [deployment.md](../deployment.md).

## Next Steps

- Register your first client: [client-registration.md](./client-registration.md)
- Integrate an app using a standard OIDC library: [first-oidc-client.md](./first-oidc-client.md)
- Token lifetimes and rotation rules: [token-policy.md](../token-policy.md)
- Endpoint reference: [api-reference.md](../api-reference.md)
