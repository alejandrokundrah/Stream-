import { betterAuth } from "better-auth";
import { pool } from "./db";
const originValues = [
  process.env.V0_RUNTIME_URL,
  process.env.V0_DEV_APP_URL,
  process.env.V0_BUILD_URL,
  process.env.V0_SANDBOX_URL,
  process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : undefined,
  process.env.VERCEL_PROJECT_PRODUCTION_URL
    ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`
    : undefined,
].filter((value): value is string => Boolean(value));

export const auth = betterAuth({
  database: pool,
  emailAndPassword: { enabled: true },
  baseURL:
    process.env.BETTER_AUTH_URL ??
    (process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : undefined),
  trustedOrigins: [
    "http://localhost:3000",
    "https://design-and-tmdb-integration-44m.v0.build",
    "https://design-and-tmdb-integration-5j.v0.build",
    "https://sb-3brbzpc2yyjb.vercel.run",
    ...originValues,
  ],
  ...(process.env.NODE_ENV === "development"
    ? { advanced: { defaultCookieAttributes: { sameSite: "none" as const, secure: true } } }
    : {}),
});
