import path from "node:path";
import { fileURLToPath } from "node:url";
import cookieParser from "cookie-parser";
import express from "express";
import helmet from "helmet";
import { env } from "./config/env.js";
import { httpLogger } from "./infrastructure/logging/logger.js";
import {
  createLimiters,
  type LimitConfig,
} from "./infrastructure/rate-limiting/rate-limit.middleware.js";
import { errorHandler } from "./middleware/error-handler.js";
import { notFoundHandler } from "./middleware/not-found.js";
import { createAuthenticationRouter } from "./modules/authentication/authentication.routes.js";
import { healthRouter } from "./routes/health.routes.js";
import { loadSession } from "./modules/sessions/session.middleware.js";
import { createSessionRouter } from "./modules/authentication/session.routes.js";
import { createAuthorizeRouter } from "./modules/oauth/authorization.controller.js";
import { createTokenRouter } from "./modules/oauth/token.controller.js";
import { createOidcRouter } from "./modules/oidc/oidc.routes.js";
import { createUserInfoRouter } from "./modules/oidc/userinfo.routes.js";
import { createRevokeRouter } from "./modules/tokens/revoke.routes.js";
import { createLogoutRouter } from "./modules/oidc/logout.routes.js";
import { createAdminRouter } from "./modules/admin/admin.routes.js";

export interface AppOptions {
  limits?: Partial<LimitConfig>;
}
const publicDir = fileURLToPath(new URL("../public", import.meta.url));
export function createApp(options: AppOptions = {}) {
  const app = express();
  app.use(httpLogger);
  app.disable("x-powered-by");
  app.set("trust proxy", env.TRUST_PROXY);
  app.use(helmet());

  app.use("/assets", express.static(publicDir, { index: false, maxAge: "1h" }));
  app.use(express.json({ limit: "32kb" }));
  app.use(express.urlencoded({ extended: false, limit: "32kb" }));
  app.use(cookieParser());
  app.use(loadSession);
  const limiters = createLimiters(options.limits);
  app.use(healthRouter);
  app.use(createAuthenticationRouter(limiters));
  app.use(createAuthorizeRouter(limiters));
  app.use(createSessionRouter(limiters));
  app.use(createTokenRouter(limiters));
  app.use(createRevokeRouter(limiters));
  app.use(createLogoutRouter(limiters));
  app.use(createOidcRouter());
  app.use(createUserInfoRouter(limiters));
  app.use(createAdminRouter(limiters));
  const dashboardDir =
    env.DASHBOARD_DIR ?? fileURLToPath(new URL("../../dashboard/dist", import.meta.url));
  app.use("/admin", express.static(dashboardDir, { index: false, redirect: false }));
  app.get("/admin/*splat", limiters.adminIp, (_req, res) =>
    res.sendFile(path.join(dashboardDir, "index.html")),
  );
  app.get("/admin", limiters.adminIp, (_req, res) =>
    res.sendFile(path.join(dashboardDir, "index.html")),
  );
  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}
