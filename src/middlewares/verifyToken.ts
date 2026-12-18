import type { NextFunction, Request, Response } from "express";
import { createRemoteJWKSet, jwtVerify } from "jose";
import { authBaseUrl, serverBaseUrl } from "../config/auth.js";
import { ApiError } from "../lib/apiError.js";
import { findOrCreateUserProfile } from "../modules/users/user.service.js";
import type { UserRole } from "../modules/users/user.types.js";

/**
 * JWKS is fetched directly from the Express deployment (SERVER_URL), not
 * through the client proxy, so verification never depends on the client app.
 */
const jwks = createRemoteJWKSet(new URL("/api/auth/jwks", serverBaseUrl));

function extractBearerToken(req: Request): string | null {
  const header = req.headers.authorization;
  if (!header) return null;
  const [scheme, token] = header.split(" ");
  if (!token || scheme?.toLowerCase() !== "bearer") return null;
  return token.trim() || null;
}

/**
 * verifyToken
 * 1. Requires a Bearer JWT (401 if missing/malformed).
 * 2. Verifies signature, issuer, audience and expiry against Better Auth JWKS (401 if invalid/expired).
 * 3. Loads the live application profile from MongoDB (role + blocked status are never read from the token).
 * 4. Rejects blocked accounts with 403.
 */
export async function verifyToken(req: Request, _res: Response, next: NextFunction) {
  try {
    const token = extractBearerToken(req);
    if (!token) {
      throw ApiError.unauthorized("Authentication required");
    }

    let subject: string | undefined;
    try {
      const { payload } = await jwtVerify(token, jwks, {
        issuer: authBaseUrl,
        audience: authBaseUrl,
      });
      subject = typeof payload.sub === "string" ? payload.sub : undefined;
    } catch {
      throw ApiError.unauthorized("Session token is invalid or has expired");
    }

    if (!subject) {
      throw ApiError.unauthorized("Session token is invalid or has expired");
    }

    const profile = await findOrCreateUserProfile(subject);
    if (!profile) {
      throw ApiError.unauthorized("Account no longer exists");
    }

    if (profile.status === "blocked") {
      throw ApiError.forbidden("Your account has been blocked. Please contact support.");
    }

    req.user = {
      id: profile._id,
      role: profile.role,
      status: profile.status,
      profile,
    };

    next();
  } catch (error) {
    next(error);
  }
}

function requireRole(role: UserRole) {
  return (req: Request, _res: Response, next: NextFunction) => {
    if (!req.user) {
      next(ApiError.unauthorized("Authentication required"));
      return;
    }
    if (req.user.role !== role) {
      next(ApiError.forbidden(`This action requires the ${role} role`));
      return;
    }
    next();
  };
}

/** Must be used after verifyToken. */
export const verifyAdmin = requireRole("admin");
export const verifySeller = requireRole("seller");
export const verifyBuyer = requireRole("buyer");

/** Allows any one of the given roles. Use after verifyToken. */
export function verifyAnyRole(...roles: UserRole[]) {
  return (req: Request, _res: Response, next: NextFunction) => {
    if (!req.user) {
      next(ApiError.unauthorized("Authentication required"));
      return;
    }
    if (!roles.includes(req.user.role)) {
      next(ApiError.forbidden("You do not have permission to perform this action"));
      return;
    }
    next();
  };
}
