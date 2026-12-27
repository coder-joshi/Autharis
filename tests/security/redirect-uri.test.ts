import request from "supertest";
import { beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../../apps/server/src/app.js";
import { clientService } from "../../apps/server/src/modules/clients/client.service.js";
import { resetDatabase } from "../helpers/db.js";

const registered = "https://app.example.com/callback";
const challenge = "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM";

const mutations = [
  registered + "/",
  registered + "?a=b",
  registered + "#x",
  registered.replace("https", "http"),
  registered.toUpperCase(),
  "https://app.example.com:443/callback",
  "https://app.example.com./callback",
  "https://app.example.com/callback/..",
  "https://app.example.com/callback%2f",
  "https://app.example.com/Callback",
  "https://app.example.com@evil.com/callback",
  "https://evil.com/callback",
  "https://app.example.com.evil.com/callback",
  "//app.example.com/callback",
  "https://app.example.com\\@evil.com/callback",
  " " + registered,
  registered + " ",
  registered + "\n",
  "javascript:alert(1)",
  "data:text/html,x",
  "",
];

beforeEach(resetDatabase);

describe("redirect URI exact matching", () => {
  it.each(mutations)("returns fatal 400 HTML without Location for %j", async (mutation) => {
    const { client } = await clientService.register({
      name: "Redirect test client",
      type: "public",
      redirectUris: [registered],
    });
    const params = new URLSearchParams({
      client_id: client.clientId,
      redirect_uri: mutation,
      response_type: "code",
      scope: "openid",
      state: "test-state",
      code_challenge: challenge,
      code_challenge_method: "S256",
    });

    const res = await request(createApp()).get(`/authorize?${params}`);

    expect(res.status).toBe(400);
    expect(res.type).toBe("text/html");
    expect(res.headers.location).toBeUndefined();
  });
});
