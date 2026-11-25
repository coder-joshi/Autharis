#!/usr/bin/env bash
# Generates an RSA 3072 signing key pair for Autharis (RS256).
set -euo pipefail
umask 077

out_dir="${1:-.keys}"
mkdir -p "$out_dir"
stamp="$(date -u +%Y%m%dT%H%M%SZ)"
private_key="$out_dir/signing-$stamp.private.pem"
public_key="$out_dir/signing-$stamp.public.pem"

if [ -e "$private_key" ] || [ -e "$public_key" ]; then
  echo "refusing to overwrite signing keys for timestamp $stamp" >&2
  exit 1
fi

openssl genpkey -algorithm RSA -pkeyopt rsa_keygen_bits:3072 -out "$private_key"
openssl pkey -in "$private_key" -pubout -out "$public_key"
chmod 600 "$private_key"
chmod 644 "$public_key"

echo "Private key (secret, never commit): $private_key"
echo "Public key:                             $public_key"
echo "Set in .env: AUTHARIS_SIGNING_KEY_PATH=$private_key"
