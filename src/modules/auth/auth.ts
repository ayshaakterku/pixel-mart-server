import { betterAuth } from "better-auth";
import { APIError, createAuthMiddleware } from "better-auth/api";
import { toNodeHandler } from "better-auth/node";
import { jwt } from "better-auth/plugins";
import { mongodbAdapter } from "@better-auth/mongo-adapter";
import { authBaseUrl } from "../../config/auth.js";
import { getDb, getMongoClient } from "../../config/db.js";
import { env } from "../../config/env.js";
import { ensureUserProfile } from "../users/user.service.js";
import { ensureIndexes } from "../../config/indexes.js";
import {
  PASSWORD_RESET_TTL_MINUTES,
  sendPasswordResetEmail,
} from "./password-reset-email.js";

const PASSWORD_POLICY_MESSAGE =
  "Password must be at least 6 characters and include an uppercase and a lowercase letter.";

/** Shared policy for registration and password reset: 6+ chars, upper + lower. */
export function assertPasswordPolicy(password: string) {
  if (password.length < 6 || !/[A-Z]/.test(password) || !/[a-z]/.test(password)) {
    throw new APIError("BAD_REQUEST", { message: PASSWORD_POLICY_MESSAGE });
  }
}

let authPromise: ReturnType<typeof createAuth> | null = null;
let cachedHandler: {
  auth: Awaited<ReturnType<typeof createAuth>>;
  handler: ReturnType<typeof toNodeHandler>;
} | null = null;

async function createAuth() {
  if (!env.BETTER_AUTH_SECRET) {
    throw new Error("BETTER_AUTH_SECRET is not configured. Add it to your .env file.");
  }

  const [db, client] = await Promise.all([getDb(), getMongoClient()]);

  // Index creation is idempotent and cached with the auth singleton.
  ensureIndexes().catch((error) => {
    console.error("[indexes] failed to ensure indexes:", error);
  });

  const googleProvider =
    env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET
      ? {
          google: {
            clientId: env.GOOGLE_CLIENT_ID,
            clientSecret: env.GOOGLE_CLIENT_SECRET,
            prompt: "select_account" as const,
          },
        }
      : undefined;

  return betterAuth({
    baseURL: authBaseUrl,
    secret: env.BETTER_AUTH_SECRET,
    database: mongodbAdapter(db, { client }),
    trustedOrigins: Array.from(
      new Set(
        [env.CLIENT_URL, authBaseUrl, env.SERVER_URL].map((origin) => origin.replace(/\/+$/, "")),
      ),
    ),
    emailAndPassword: {
      enabled: true,
      minPasswordLength: 6,
      requireEmailVerification: false,
      // One-time tokens expire after one hour and any other active sessions are
      // revoked once the password actually changes.
      resetPasswordTokenExpiresIn: PASSWORD_RESET_TTL_MINUTES * 60,
      revokeSessionsOnPasswordReset: true,
      sendResetPassword: async ({ user, url }) => {
        // The Better Auth url points to <client>/api/auth/reset-password/<token>
        // which proxies to Express and redirects to the client reset page.
        await sendPasswordResetEmail({ to: user.email, name: user.name, url });
      },
      onPasswordReset: async ({ user }) => {
        console.log(`Password reset for ${user.email}`);
      },
    },
    ...(googleProvider ? { socialProviders: googleProvider } : {}),
    plugins: [
      jwt({
        jwt: {
          issuer: authBaseUrl,
          audience: authBaseUrl,
          expirationTime: "15m",
        },
      }),
    ],
    hooks: {
      before: createAuthMiddleware(async (ctx) => {
        // Server-side password policy: at least 6 characters with one uppercase
        // and one lowercase letter, enforced for registration and reset alike.
        if (ctx.path === "/sign-up/email") {
          const body = ctx.body as { password?: unknown } | undefined;
          assertPasswordPolicy(typeof body?.password === "string" ? body.password : "");
        } else if (ctx.path === "/reset-password") {
          const body = ctx.body as { newPassword?: unknown } | undefined;
          assertPasswordPolicy(typeof body?.newPassword === "string" ? body.newPassword : "");
        }
      }),
    },
    databaseHooks: {
      user: {
        create: {
          // Every new user (email/password or Google) starts as an active buyer.
          after: async (user) => {
            try {
              await ensureUserProfile({
                id: user.id,
                name: user.name,
                email: user.email,
                image: user.image ?? null,
              });
            } catch (error) {
              // verifyToken lazily recreates a missing profile, so signup should
              // not fail because of a transient profile-write error.
              console.error("[auth] failed to create user profile:", error);
            }
          },
        },
      },
    },
    advanced: {
      cookiePrefix: "pixelmart",
      defaultCookieAttributes: {
        httpOnly: true,
        sameSite: "lax",
        secure: env.NODE_ENV === "production",
      },
    },
  });
}

export function getAuth() {
  if (!authPromise) {
    authPromise = createAuth().catch((error: unknown) => {
      authPromise = null;
      throw error;
    });
  }
  return authPromise;
}

/** Node/Express handler for `/api/auth/*` (mounted before express.json). */
export async function getAuthNodeHandler(): Promise<ReturnType<typeof toNodeHandler>> {
  const auth = await getAuth();
  if (!cachedHandler || cachedHandler.auth !== auth) {
    cachedHandler = { auth, handler: toNodeHandler(auth) };
  }
  return cachedHandler.handler;
}
