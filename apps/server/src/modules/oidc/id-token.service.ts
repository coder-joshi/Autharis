import { createHash } from "node:crypto";
import { SignJWT, type JWTPayload } from "jose";
import { env } from "../../config/env.js";
import { getSigningKey, SIGNING_ALG } from "../../infrastructure/cryptography/signing-keys.js";

/** Left half of SHA-256(access token), base64url (OIDC Core 3.1.3.6). */
export function atHash(accessToken: string): string {
  return createHash("sha256")
    .update(accessToken, "ascii")
    .digest()
    .subarray(0, 16)
    .toString("base64url");
}

export async function signIdToken(input: {
  clientId: string;
  sub: string;
  authTime: Date;
  nonce?: string | null;
  accessToken?: string;
  claims: Record<string, unknown>;
}): Promise<string> {
  const { kid, privateKey } = await getSigningKey();
  const now = Math.floor(Date.now() / 1000);
  const payload: JWTPayload = {
    ...input.claims,
    auth_time: Math.floor(input.authTime.getTime() / 1000),
  };
  if (input.nonce) payload.nonce = input.nonce;
  if (input.accessToken) payload.at_hash = atHash(input.accessToken);

  return new SignJWT(payload)
    .setProtectedHeader({ alg: SIGNING_ALG, kid })
    .setIssuer(env.AUTHARIS_ISSUER)
    .setSubject(input.sub)
    .setAudience(input.clientId)
    .setIssuedAt(now)
    .setExpirationTime(now + env.ID_TOKEN_TTL_SECONDS)
    .sign(privateKey);
}
