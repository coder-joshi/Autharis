# Backup and Recovery

PostgreSQL holds all users, clients, sessions, tokens, consents, and audit events. The signing private key is stored **outside** the database on disk.

## Database backup

Use `pg_dump` in custom format (`-Fc`):

```bash
C="docker compose --env-file .env.production -f docker-compose.prod.yml"
$C exec -T db pg_dump -U autharis -Fc autharis > "autharis-$(date -u +%Y%m%dT%H%M%SZ).dump"
```

Encrypt the dump and copy it off the host. Never commit database dumps to Git.

## Database restore

Restore a dump into an empty database:

```bash
C="docker compose --env-file .env.production -f docker-compose.prod.yml"
$C exec -T db pg_restore -U autharis -d autharis --clean --if-exists < autharis-<stamp>.dump
```

## Signing key backup

The signing private key (`keys/signing-current.private.pem`) is not included in database dumps.

- Keep an encrypted offline copy of the active private key (and any retired public keys still in `keys/public/`).
- If the private key is lost, you can generate and deploy a new key (clients will re-read `/jwks`), but every ID token signed by the lost key stops validating immediately.

## Rehearsing a restore

Before relying on backups, rehearse a full restore on a second clean machine:

1. Start a fresh database container with `docker-compose.prod.yml`.
2. Restore the dump using `pg_restore`.
3. Install the signing key with `10001:10001` ownership and `chmod 400`.
4. Start Autharis, check `/ready`, and verify the expected users are present and can sign in.
