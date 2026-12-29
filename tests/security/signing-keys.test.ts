import { createPrivateKey, createPublicKey, generateKeyPairSync } from "node:crypto";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createLocalJWKSet, jwtVerify, SignJWT } from "jose";
import { afterAll, afterEach, describe, expect, it } from "vitest";
import { env } from "../../apps/server/src/config/env.js";
import {
  getPublishedJwks,
  getSigningKey,
  loadSigningKeys,
  resetSigningKeysForTests,
  SIGNING_ALG,
} from "../../apps/server/src/infrastructure/cryptography/signing-keys.js";

const originalKeyPath = env.AUTHARIS_SIGNING_KEY_PATH;
const originalExtraDir = env.AUTHARIS_EXTRA_PUBLIC_KEYS_DIR;
const scratch = mkdtempSync(join(tmpdir(), "autharis-signing-test-"));

afterEach(() => {
  env.AUTHARIS_SIGNING_KEY_PATH = originalKeyPath;
  env.AUTHARIS_EXTRA_PUBLIC_KEYS_DIR = originalExtraDir;
  resetSigningKeysForTests();
});

describe("signing key loader", () => {
  it("fails for missing, undersized, or non-RSA private keys", async () => {
    env.AUTHARIS_SIGNING_KEY_PATH = join(scratch, "missing.pem");
    await expect(loadSigningKeys()).rejects.toThrow();
    resetSigningKeysForTests();

    const weak = generateKeyPairSync("rsa", { modulusLength: 1024 });
    env.AUTHARIS_SIGNING_KEY_PATH = join(scratch, "weak.pem");
    writeFileSync(
      env.AUTHARIS_SIGNING_KEY_PATH,
      weak.privateKey.export({ type: "pkcs8", format: "pem" }),
    );
    await expect(loadSigningKeys()).rejects.toThrow(/at least 2048 bits/);
    resetSigningKeysForTests();

    const ec = generateKeyPairSync("ec", { namedCurve: "P-256" });
    env.AUTHARIS_SIGNING_KEY_PATH = join(scratch, "ec.pem");
    writeFileSync(
      env.AUTHARIS_SIGNING_KEY_PATH,
      ec.privateKey.export({ type: "pkcs8", format: "pem" }),
    );
    await expect(loadSigningKeys()).rejects.toThrow(/at least 2048 bits/);
  });

  it("publishes stable public-only keys and includes extra public keys without duplicates", async () => {
    const active = readFileSync(originalKeyPath, "utf8");
    const extraDir = join(scratch, "extra");
    const { publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
    const extraPem = publicKey.export({ type: "spki", format: "pem" });
    env.AUTHARIS_SIGNING_KEY_PATH = join(scratch, "active.pem");
    writeFileSync(env.AUTHARIS_SIGNING_KEY_PATH, active);
    env.AUTHARIS_EXTRA_PUBLIC_KEYS_DIR = extraDir;
    mkdirSync(extraDir);
    writeFileSync(join(extraDir, "extra.pem"), extraPem);
    writeFileSync(join(extraDir, "same-key.pem"), createPublicPemFromPrivate(active));

    const first = await getPublishedJwks();
    const second = await getPublishedJwks();
    expect(first).toHaveLength(2);
    expect(first.map((key) => key.kid)).toEqual(second.map((key) => key.kid));
    expect(JSON.stringify(first)).not.toMatch(/"d"|PRIVATE/);
  });

  it("reloads the same key and kid across restarts so previously signed tokens remain verifiable", async () => {
    const keyPath = join(scratch, "persisted.pem");
    writeFileSync(keyPath, readFileSync(originalKeyPath, "utf8"));
    env.AUTHARIS_SIGNING_KEY_PATH = keyPath;

    const firstKey = await getSigningKey();
    const firstJwks = await getPublishedJwks();
    const jwt = await new SignJWT({ sub: "user-1" })
      .setProtectedHeader({ alg: SIGNING_ALG, kid: firstKey.kid })
      .setIssuer(env.AUTHARIS_ISSUER)
      .setAudience("client-1")
      .setIssuedAt()
      .setExpirationTime("10m")
      .sign(firstKey.privateKey);

    // Simulate process restart / redeploy reading from the same mounted key file.
    resetSigningKeysForTests();

    const reloadedKey = await getSigningKey();
    const reloadedJwks = await getPublishedJwks();
    expect(reloadedKey.kid).toBe(firstKey.kid);
    expect(reloadedJwks).toEqual(firstJwks);

    const { payload } = await jwtVerify(jwt, createLocalJWKSet({ keys: reloadedJwks }), {
      issuer: env.AUTHARIS_ISSUER,
      audience: "client-1",
      algorithms: [SIGNING_ALG],
    });
    expect(payload.sub).toBe("user-1");
  });
});

function createPublicPemFromPrivate(pem: string): string {
  return createPublicKey(createPrivateKey(pem)).export({ type: "spki", format: "pem" }).toString();
}

afterAll(() => rmSync(scratch, { recursive: true, force: true }));
