# PixelMart — Server

**PixelMart** is a multi-vendor digital product marketplace for independent creators to sell downloadable digital goods (templates, UI kits, source code, graphics, e-books, presentation decks). This repository contains the **Express + TypeScript + MongoDB REST API**.

- **Live API:** _to be added after deployment_
- **Client repository:** `../client` (Next.js App Router)
- **Design/feature docs:** `../docs/features.md`, `../docs/design.md`

## Key features

- Better Auth (email/password + Google) mounted on Express with the MongoDB adapter and JWT plugin
- JWT verification in Express using Better Auth's remote JWKS; reusable `verifyToken`, `verifyAdmin`, `verifySeller`, `verifyBuyer` middleware with live role/blocked checks from MongoDB
- Modular pattern: `src/modules/<name>/{routes,controller,service,validation}.ts`
- MongoDB collections: `users`, `sellerApplications`, `categories`, `products`, `orders`, `reviews` (Better Auth owns its own collections)
- Indexed queries and aggregation pipelines for storefront search/filter/sort/pagination and every dashboard statistic
- Seller applications with admin approval, product moderation with rejection reasons
- SSLCommerz sandbox payments initiated and validated server-side, with idempotent paid-state transitions and IPN handling
- Supabase Storage private bucket with signed upload/download URLs for product files
- AI product recommendations through a server-only LLM API key with rate limiting and timeouts
- Storefront helpers: wishlist toggle/list and product comparison

## Tech stack & npm packages

| Package | Purpose |
| --- | --- |
| `express` 5, `typescript`, `tsx` | HTTP server and tooling |
| `mongodb` | Official MongoDB driver (shared client, serverless-safe caching) |
| `better-auth` + `@better-auth/mongo-adapter` | Authentication, JWT and JWKS plugins |
| `jose` | JWT verification against remote JWKS |
| `zod` | Request validation and environment schema |
| `cors`, `helmet`, `cookie-parser` | CORS for the exact client origin, security headers, cookies |
| `express-rate-limit` | Rate limiting (AI endpoint and auth-sensitive routes) |
| `dotenv` | Local env loading |
| `eslint`, `typescript-eslint`, `@eslint/js` | Linting |

Additional SDK packages added in later phases: `@supabase/supabase-js` (signed storage URLs), `@better-auth/mongo-adapter`.

## Getting started

```bash
npm install
cp .env.example .env
npm run dev
```

The API starts at http://localhost:5000. Health check: `GET /api/health`.

### Environment variables

| Variable | Required | Description |
| --- | --- | --- |
| `NODE_ENV` | no | `development` / `production` / `test` |
| `PORT` | no | Local port (default `5000`) |
| `SERVER_URL` | yes | Public URL of this API (used for payment callbacks and Better Auth) |
| `CLIENT_URL` | yes | Exact client origin allowed by CORS |
| `MONGODB_URI` | yes | MongoDB Atlas connection string |
| `MONGODB_DB_NAME` | no | Database name (default `pixelmart`) |
| `BETTER_AUTH_SECRET` | yes | Long random secret for Better Auth |
| `BETTER_AUTH_URL` | yes | Same as `SERVER_URL` for Better Auth base URL |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | Google login | OAuth credentials |
| `ADMIN_NAME`, `ADMIN_EMAIL`, `ADMIN_PASSWORD` | seed | Initial admin credentials read only by the seed script |
| `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_BUCKET` | uploads | Supabase private storage bucket |
| `IMGBB_API_KEY` | profile uploads | imgBB key used only by the server |
| `SSLCOMMERZ_STORE_ID`, `SSLCOMMERZ_STORE_PASSWORD`, `SSLCOMMERZ_IS_SANDBOX` | payments | SSLCommerz sandbox credentials |
| `AI_API_KEY`, `AI_BASE_URL`, `AI_MODEL` | AI finder | OpenAI-compatible LLM endpoint, key only on server |

Never commit `.env` files. Use `.env.example` as the template.

### Scripts

| Command | Purpose |
| --- | --- |
| `npm run dev` | Start with hot reload (`tsx watch`) |
| `npm run build` | Compile TypeScript to `dist/` |
| `npm run start` | Run the compiled server |
| `npm run typecheck` | TypeScript check without emit |
| `npm run lint` | ESLint |
| `npm run seed:admin` | Create/promote the initial admin from env (added in the auth phase) |

## Response format

All JSON endpoints use:

```json
{ "success": true, "message": "Success", "data": {}, "meta": { "total": 0, "page": 1, "limit": 12, "totalPages": 1 } }
```

Errors use `{ "success": false, "message": "...", "errors": [...] }` with 400 validation, 401 missing/invalid/expired token, 403 wrong role/owner or blocked user, 404 missing resource, 409 conflict, 429 rate limited, 500 server error.

## Authentication & token verification flow (Better Auth JWT + JWKS)

1. **Issue:** The client authenticates through Better Auth (`emailAndPassword` and `google` providers) mounted on Express at `/api/auth/*`. The Better Auth `jwt` plugin exposes `GET /api/auth/token` (signed JWT) and `GET /api/auth/jwks` (public keys). Better Auth owns its auth collections (`user`, `session`, `account`, `verification`, `jwks`) in the same MongoDB database.
2. **Defaults:** A `databaseHooks.user.create.before` hook forces `role: "buyer"` and `status: "active"` on every new user (email or Google). `role` and `status` are never accepted from client payloads.
3. **Send:** The client calls the Express API with `Authorization: Bearer <token>`.
4. **Verify signature:** `verifyToken` extracts the bearer token (401 if missing), reads the token header `kid`, and verifies the signature, `iss` and `aud` against the remote JWKS (`${BETTER_AUTH_URL}/api/auth/jwks`, cached with `jose`'s `createRemoteJWKSet`). Invalid or expired tokens return 401.
5. **Load live state:** After the JWT is verified, `sub` is used to load the application `users` document from MongoDB. If the user does not exist → 401. If `status === "blocked"` → 403. Role and blocked status always come from the database, so admin changes apply immediately without waiting for token expiry.
6. **Authorize:** `req.user` is populated from the database document, never from client input. `verifyAdmin`, `verifySeller` and `verifyBuyer` check the role and return 403 for the wrong role. Controllers additionally check resource ownership (e.g. seller owns product, buyer owns order) and return 403 on mismatch.
7. **Serverless:** The MongoDB client promise is cached on `globalThis` and reused across Vercel function invocations; the JWKS remote set is cached in module scope and refetched when an unknown `kid` appears.

## Project structure

```
api/index.ts              Vercel serverless entry (exports the Express app)
vercel.json               Rewrites every route to /api
src/
  app.ts                  Express app: security, CORS, parsers, routes, error handlers
  index.ts                Local server bootstrap (connects MongoDB, listens)
  config/env.ts           Zod-validated environment
  config/db.ts            Shared MongoDB client/db with serverless-safe caching
  lib/apiError.ts         ApiError helpers
  lib/apiResponse.ts      sendSuccess, sendError, pagination meta
  middlewares/            errorHandler, notFound, validate
  modules/health/         Health route (modular pattern example)
  modules/<name>/         routes, controller, service, validation per domain
```

## Deployment (Vercel)

- Root directory: this `server/` folder; `vercel.json` rewrites all paths to `api/index.ts`.
- Set every server environment variable in the Vercel project (never in code).
- MongoDB Atlas network access must allow Vercel (0.0.0.0/0 or Vercel IP ranges).
- CORS allows exactly `CLIENT_URL` with credentials.
