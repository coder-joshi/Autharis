import { createPrivateKey, createPublicKey, type KeyObject } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { calculateJwkThumbprint, importPKCS8, type JWK } from "jose";
import { env } from "../../config/env.js";

export const SIGNING_ALG = "RS256";

type SigningKey = Awaited<ReturnType<typeof importPKCS8>>;
interface Loaded {
  kid: string;
  privateKey: SigningKey;
  jwks: JWK[];
}

function assertStrongRsa(key: KeyObject, label: string): void {
  const details = key.asymmetricKeyDetails;
  if (key.asymmetricKeyType !== "rsa" || !details?.modulusLength || details.modulusLength < 2048) {
    throw new Error(`${label} must be an RSA key of at least 2048 bits`);
  }
}

async function toPublicJwk(publicKey: KeyObject): Promise<JWK> {
  const { kty, n, e } = publicKey.export({ format: "jwk" });
  const core: JWK = { kty, n, e };
  const kid = await calculateJwkThumbprint(core, "sha256");
  return { ...core, kid, alg: SIGNING_ALG, use: "sig" };
}

let loading: Promise<Loaded> | undefined;

async function load(): Promise<Loaded> {
  const pem = readFileSync(env.AUTHARIS_SIGNING_KEY_PATH, "utf8");
  const privateObject = createPrivateKey(pem);
  assertStrongRsa(privateObject, "AUTHARIS_SIGNING_KEY_PATH");
  const active = await toPublicJwk(createPublicKey(privateObject));
  const jwks: JWK[] = [active];

  const dir = env.AUTHARIS_EXTRA_PUBLIC_KEYS_DIR;
  if (dir) {
    for (const file of readdirSync(dir)
      .filter((name) => name.endsWith(".pem"))
      .sort()) {
      const publicKey = createPublicKey(readFileSync(path.join(dir, file), "utf8"));
      assertStrongRsa(publicKey, file);
      const jwk = await toPublicJwk(publicKey);
      if (!jwks.some((key) => key.kid === jwk.kid)) jwks.push(jwk);
    }
  }

  return {
    kid: active.kid!,
    privateKey: await importPKCS8(pem, SIGNING_ALG),
    jwks,
  };
}

/** Loads once. Call at startup so invalid key material fails fast. */
export function loadSigningKeys(): Promise<Loaded> {
  loading ??= load();
  return loading;
}

export async function getSigningKey() {
  const { kid, privateKey } = await loadSigningKeys();
  return { kid, privateKey };
}

export async function getPublishedJwks(): Promise<JWK[]> {
  return (await loadSigningKeys()).jwks;
}

/** Tests only. */
export function resetSigningKeysForTests(): void {
  loading = undefined;
}
