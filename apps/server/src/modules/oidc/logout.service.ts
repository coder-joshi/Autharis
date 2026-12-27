import { createLocalJWKSet, jwtVerify } from "jose";
import { env } from "../../config/env.js";
import { getPublishedJwks } from "../../infrastructure/cryptography/signing-keys.js";
import { clientService } from "../clients/client.service.js";

export type LogoutRequest =
  | { ok: true; redirectUri?: string; state?: string; hadParams: boolean }
  | { ok: false; message: string };

const one = (raw: Record<string, unknown>, k: string): string | undefined | null => {
  const v = raw[k];
  if (v === undefined) return undefined;
  return typeof v === "string" && v.length <= 4096 ? v : null;
};

async function audienceOfHint(hint: string): Promise<string | null> {
  try {
    const jwks = createLocalJWKSet({ keys: await getPublishedJwks() });
    const { payload } = await jwtVerify(hint, jwks, {
      issuer: env.AUTHARIS_ISSUER,
      algorithms: ["RS256"],
      clockTolerance: 10 * 365 * 24 * 3600, // expired ID tokens are valid hints
    });
    return typeof payload.aud === "string" ? payload.aud : null;
  } catch {
    return null;
  }
}

export async function resolveLogoutRequest(raw: Record<string, unknown>): Promise<LogoutRequest> {
  const hint = one(raw, "id_token_hint");
  const clientIdParam = one(raw, "client_id");
  const uri = one(raw, "post_logout_redirect_uri");
  const state = one(raw, "state");

  if (hint === null || clientIdParam === null || uri === null || state === null) {
    return { ok: false, message: "Malformed logout request." };
  }

  const hadParams = [hint, clientIdParam, uri].some((v) => v !== undefined);
  let clientId = clientIdParam ?? undefined;

  if (hint) {
    const aud = await audienceOfHint(hint);
    if (!aud) return { ok: false, message: "The id_token_hint is not valid." };
    if (clientId !== undefined && clientId !== aud) {
      return { ok: false, message: "client_id does not match the token." };
    }
    clientId = aud;
  }

  if (uri === undefined) return { ok: true, state: undefined, hadParams };

  const client = clientId ? await clientService.findActive(clientId) : null;
  if (!client || !client.postLogoutRedirectUris.includes(uri)) {
    return { ok: false, message: "The post_logout_redirect_uri is not registered." };
  }
  return { ok: true, redirectUri: uri, state: state ?? undefined, hadParams };
}
