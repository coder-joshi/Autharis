import { Router } from "express";
import { buildDiscoveryDocument } from "./discovery.service.js";
import { getPublishedJwks } from "../../infrastructure/cryptography/signing-keys.js";

export function createOidcRouter(): Router {
  const router = Router();
  router.get("/.well-known/openid-configuration", (_req, res) => {
    res.setHeader("Access-Control-Allow-Origin", "*");
    res.setHeader("Cache-Control", "public, max-age=3600");
    res.json(buildDiscoveryDocument());
  });
  router.get("/jwks", async (_req, res) => {
    res.setHeader("Access-Control-Allow-Origin", "*");
    res.setHeader("Cache-Control", "public, max-age=300");
    res.json({ keys: await getPublishedJwks() });
  });
  return router;
}
