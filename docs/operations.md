# Operations

## Signing key rotation

Rotate signing keys without interrupting token verification:

1. Generate a new key pair with `scripts/generate-signing-key.sh`.
2. Copy the new public PEM into `AUTHARIS_EXTRA_PUBLIC_KEYS_DIR` and restart. This publishes the new `kid` before it is used.
3. Wait at least 24 hours for client JWKS caches to refresh.
4. Copy the old public PEM into the extra directory, set `AUTHARIS_SIGNING_KEY_PATH` to the new private key, and restart. New tokens use the new key while old tokens remain verifiable.
5. Once the old key's last token has expired plus the cache window (at least `ID_TOKEN_TTL_SECONDS` plus 24 hours), remove its public PEM and restart.

## Compromised signing key

Switch to a fresh key immediately and remove the compromised public PEM from the extra directory in the same restart, so tokens signed by it stop validating. Revoke sessions and tokens as needed through the admin action, investigate relevant audit logs, and record an audit event.
