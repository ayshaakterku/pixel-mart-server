import { env } from "./env.js";

/**
 * Better Auth's public base URL. Auth routes are reverse-proxied by Next.js
 * at /api/auth/* so cookies stay first-party; therefore this is the client
 * origin, not the Express origin. JWTs use it as both issuer and audience.
 */
export const authBaseUrl = (env.BETTER_AUTH_URL ?? env.CLIENT_URL).replace(/\/+$/, "");

/** Direct Express base URL, used for JWKS verification and Stripe webhooks. */
export const serverBaseUrl = env.SERVER_URL.replace(/\/+$/, "");

/** Exact client origin for CORS; trailing slashes are normalised away. */
export const clientOrigin = env.CLIENT_URL.replace(/\/+$/, "");
