import { describe, expect, it } from "vitest";
import { verifyPkceS256 } from "../../apps/server/src/modules/oauth/pkce.js";

const verifier = "dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk";
const challenge = "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM";

describe("PKCE S256", () => {
  it("accepts the RFC 7636 test vector", () => {
    expect(verifyPkceS256(verifier, challenge)).toBe(true);
  });

  it("rejects a wrong verifier", () => {
    expect(verifyPkceS256(verifier + "x", challenge)).toBe(false);
  });

  it("rejects verifiers outside 43 to 128 characters", () => {
    expect(verifyPkceS256("a".repeat(42), challenge)).toBe(false);
    expect(verifyPkceS256("a".repeat(129), challenge)).toBe(false);
  });

  it("rejects characters outside the unreserved set", () => {
    expect(verifyPkceS256(verifier.slice(0, 42) + "!", challenge)).toBe(false);
  });
});
