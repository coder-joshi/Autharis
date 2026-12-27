import "dotenv/config";
import { z } from "zod";

const envBool = (fallback: boolean) =>
  z
    .enum(["true", "false"])
    .default(fallback ? "true" : "false")
    .transform((v) => v === "true");

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),

  PORT: z.coerce.number().int().min(1).max(65535).default(3000),

  DATABASE_URL: z.string().url(),
  DB_POOL_MAX: z.coerce.number().int().min(1).max(100).default(10),

  AUTHARIS_ISSUER: z
    .string()
    .url()
    .refine((v) => new URL(v).origin === v, "must be an origin with no path or trailing slash")
    .refine(
      (v) => process.env.NODE_ENV !== "production" || v.startsWith("https://"),
      "must use https in production",
    ),
  AUTHARIS_SIGNING_KEY_PATH: z.string().min(1),
  AUTHARIS_EXTRA_PUBLIC_KEYS_DIR: z.string().optional(),
  ID_TOKEN_TTL_SECONDS: z.coerce.number().int().min(60).max(3600).default(600),
  AUTH_CODE_TTL_SECONDS: z.coerce.number().int().min(10).max(600).default(60),
  ACCESS_TOKEN_TTL_SECONDS: z.coerce.number().int().min(60).max(3600).default(600),
  REFRESH_TOKEN_TTL_SECONDS: z.coerce
    .number()
    .int()
    .min(300)
    .default(14 * 24 * 3600),
  REFRESH_ABSOLUTE_TTL_SECONDS: z.coerce
    .number()
    .int()
    .min(3600)
    .default(30 * 24 * 3600),
  REQUIRE_EMAIL_VERIFICATION: envBool(true),
  TRUST_PROXY: z
    .string()
    .default("false")
    .refine((v) => v !== "true", "TRUST_PROXY=true trusts every client; use a hop count such as 1")
    .transform((v) => (v === "false" ? false : /^\d+$/.test(v) ? Number(v) : v)),
  SESSION_IDLE_TTL_SECONDS: z.coerce
    .number()
    .int()
    .min(60)
    .default(2 * 3600),
  SESSION_ABSOLUTE_TTL_SECONDS: z.coerce
    .number()
    .int()
    .min(300)
    .default(12 * 3600),
  SMTP_URL: z.string().url().optional(),
  MAIL_FROM: z.string().min(3).default("Autharis <no-reply@localhost>"),
  DASHBOARD_DIR: z.string().optional(),
});

export const env = envSchema.parse(process.env);
