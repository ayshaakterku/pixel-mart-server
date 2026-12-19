# PixelMart — Server

**PixelMart** is a multi-vendor digital product marketplace for independent creators to sell downloadable digital goods (templates, UI kits, source code, graphics, e-books, presentation decks). This repository contains the **Express + TypeScript + MongoDB REST API**.

- **Live API:** _to be added after deployment_
- **Client repository:** `../client` (Next.js App Router)
- **Design/feature docs:** `docs/features.md`, `docs/design.md`

## Key features

- Better Auth (email/password + Google) mounted on Express with the MongoDB adapter and JWT plugin
- JWT verification in Express using Better Auth's remote JWKS; reusable `verifyToken`, `verifyAdmin`, `verifySeller`, `verifyBuyer` middleware with live role/blocked checks from MongoDB
- Modular pattern: `src/modules/<name>/{routes,controller,service,validation}.ts`
- MongoDB collections: `users`, `sellerApplications`, `categories`, `products`, `orders`, `reviews` (Better Auth owns its own collections)
- Indexed queries and aggregation pipelines for storefront search/filter/sort/pagination and every dashboard statistic
- Seller applications with admin approval, product moderation with rejection reasons
- Stripe test-mode payments initiated and validated server-side (hosted Checkout + signed webhooks), with idempotent paid-state transitions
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

Additional SDK packages: `@supabase/supabase-js` (signed storage URLs); `stripe` and the LLM client are added with the payment and AI phases.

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
| `SERVER_URL` | yes | Public URL of this API. Used for the JWKS endpoint (and the Stripe webhook) |
| `CLIENT_URL` | yes | Exact client origin allowed by CORS |
| `MONGODB_URI` | yes | MongoDB Atlas connection string |
| `MONGODB_DB_NAME` | no | Database name (default `pixelmart`) |
| `BETTER_AUTH_SECRET` | yes | Long random secret for Better Auth (32+ characters) |
| `BETTER_AUTH_URL` | yes | Public URL where Better Auth is reachable — the client origin, since `/api/auth/*` is proxied through Next.js (defaults to `CLIENT_URL`) |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | Google login | OAuth credentials; redirect URI `<BETTER_AUTH_URL>/api/auth/callback/google` |
| `ADMIN_NAME`, `ADMIN_EMAIL`, `ADMIN_PASSWORD` | seed | Initial admin credentials read only by the seed script |
| `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_BUCKET` | uploads | Supabase private storage bucket |
| `IMGBB_API_KEY` | profile uploads | imgBB key used only by the server |
| `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET` | payments | Stripe test-mode secret key and webhook signing secret |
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
| `npm run seed:admin` | Create/promote the initial admin from `ADMIN_NAME`, `ADMIN_EMAIL`, `ADMIN_PASSWORD` |

## Response format

All JSON endpoints use:

```json
{ "success": true, "message": "Success", "data": {}, "meta": { "total": 0, "page": 1, "limit": 12, "totalPages": 1 } }
```

Errors use `{ "success": false, "message": "...", "errors": [...] }` with 400 validation, 401 missing/invalid/expired token, 403 wrong role/owner or blocked user, 404 missing resource, 409 conflict, 429 rate limited, 500 server error.

## Authentication & token verification flow (Better Auth JWT + JWKS)

1. **Issue:** The client calls Better Auth at the same-origin path `/api/auth/*`, which Next.js rewrites to Express (`/api/auth/*splat`). Cookies stay first-party on the client origin, so sessions survive reloads. Email/password and Google providers are enabled; the JWT plugin exposes `GET /api/auth/token` (15-minute signed JWT) and `GET /api/auth/jwks` (public keys). Better Auth owns its auth collections (`user`, `session`, `account`, `verification`, `jwks`) in the same MongoDB database. Email verification and password reset are disabled as required.
2. **Defaults:** Application profiles live in the separate `users` collection keyed by the Better Auth user id. `databaseHooks.user.create.after` creates the profile with `role: "buyer"` and `status: "active"` for every new user (email or Google); `findOrCreateUserProfile` lazily recreates a missing profile on first authenticated request. `role` and `status` are never accepted from registration, profile updates or any client payload. The registration password policy (6+ characters, at least one uppercase and one lowercase letter) is enforced in a Better Auth `hooks.before` middleware and in the client form.
3. **Send:** The client fetches a token from `/api/auth/token` and calls the Express API with `Authorization: Bearer <token>`.
4. **Verify signature:** `verifyToken` extracts the bearer token (401 if missing), and verifies its signature, `iss`, `aud` and expiry against Better Auth's remote JWKS endpoint (`${SERVER_URL}/api/auth/jwks`, cached with `jose`'s `createRemoteJWKSet`). JWT issuer and audience are both `BETTER_AUTH_URL`. Invalid or expired tokens return 401.
5. **Load live state:** After the JWT is verified, `sub` is used to load the application `users` document from MongoDB. If no profile exists → 401. If `status === "blocked"` → 403. Role and blocked status always come from the database, so admin changes apply immediately without waiting for token expiry.
6. **Authorize:** `req.user` is populated from the database document, never from client input. `verifyAdmin`, `verifySeller` and `verifyBuyer` (and `verifyAnyRole`) check the role and return 403 for the wrong role. Controllers additionally check resource ownership (e.g. seller owns product, buyer owns order) and return 403 on mismatch. `isLastActiveAdmin()` guards blocking or demoting the last active admin.
7. **Serverless:** The MongoDB client promise is cached on `globalThis` and reused across Vercel function invocations; the JWKS remote set is cached in module scope and refetched when an unknown `kid` appears.

### Auth and profile endpoints

| Endpoint | Auth | Purpose |
| --- | --- | --- |
| `/api/auth/*` | public | Better Auth handler (register, login, Google OAuth callback, session, token, JWKS) |
| `GET /api/users/me` | Bearer | Current application profile (role/status read-only) |
| `PATCH /api/users/me` | Bearer | Update `name`, `image`, `phone`, `bio`; rejects `role`, `status`, `email` (strict schema → 400) |
| `POST /api/uploads/image` | public, rate limited | Server-side imgBB proxy for profile photo uploads |
| `POST /api/uploads/product-file/sign` | seller (Bearer) | Validate file name/size and return a signed direct-upload URL + storage key for the private Supabase bucket |

### Catalog, seller applications and products

| Endpoint | Auth | Purpose |
| --- | --- | --- |
| `GET /api/categories` | public | Active categories only |
| `GET/POST/PATCH/DELETE /api/admin/categories[/:id]` | admin | Category CRUD; delete is blocked with 409 while products reference the category (deactivate instead) |
| `GET /api/seller-applications/me` | Bearer | Latest application for the signed-in user (or `null`) |
| `POST /api/seller-applications` | buyer | Submit a store application; one pending application per buyer (partial unique index) |
| `GET /api/admin/seller-applications` | admin | Paginated applications (`status`, `q`) with applicant summary |
| `PATCH /api/admin/seller-applications/:id/approve` | admin | Approve a pending application and promote the user to `seller` (blocked users rejected) |
| `PATCH /api/admin/seller-applications/:id/reject` | admin | Reject with required `reason`; buyer may re-apply |
| `GET /api/products`, `GET /api/products/:idOrSlug` | public | Approved products only, with server-side `q` (product text or creator name), `category`, `minPrice`, `maxPrice`, `rating`, `fileType`, `sort`, `page`, `limit` |
| `GET /api/products/:idOrSlug/reviews` | public | Verified, non-deleted reviews for an approved product (paginated) |
| `GET /api/home` | public | Aggregated Home overview: featured/trending/recent approved products, featured creators, latest reviews and real totals |
| `GET /api/creators/:id` | public | Active creator profile with their approved products |
| `GET/POST /api/seller/products`, `GET/PATCH/DELETE /api/seller/products/:id`, `POST /api/seller/products/:id/archive` | seller | Ownership-checked seller product management. New products and edits to approved/rejected products are `pending`; products with sales can only be archived |
| `GET /api/admin/products`, `GET /api/admin/products/:id`, `PATCH /api/admin/products/:id/{approve,reject,archive}`, `DELETE /api/admin/products/:id` | admin | Moderation with required rejection reason, archive and delete |

**Private product file flow:** the browser asks `POST /api/uploads/product-file/sign` with `{ fileName, fileSize }`. Express validates the extension/size, generates `products/<sellerId>/<uuid>.<ext>` and returns a Supabase signed upload URL. The browser uploads the bytes directly to Supabase Storage (never through Express/Vercel), then sends only the `fileKey` with product create/update. Express checks the key belongs to the seller's folder and verifies the object via Supabase metadata before storing the product; `fileKey` is never included in API responses. Products with sales cannot be deleted by sellers so order history stays intact.

Create the first admin with `npm run seed:admin` after configuring `ADMIN_*` and MongoDB. The script creates the Better Auth user if needed and promotes its profile to active admin.

## Project structure

```
api/index.ts              Vercel serverless entry (exports the Express app)
vercel.json               Rewrites every route to /api
src/
  app.ts                  Express app: security, CORS, Better Auth mount, parsers, routes, error handlers
  index.ts                Local server bootstrap (connects MongoDB, ensureIndexes, listens)
  config/env.ts           Zod-validated environment
  config/db.ts            Shared MongoDB client/db with serverless-safe caching
  config/auth.ts          Better Auth base URL and server URL helpers
  config/indexes.ts       Idempotent application index creation (users, categories, sellerApplications, products, reviews)
  lib/apiError.ts         ApiError helpers
  lib/apiResponse.ts      sendSuccess, sendError, pagination meta
  lib/money.ts            Decimal USD string → integer cents parser
  lib/objectId.ts         Mongo ObjectId validation helpers
  lib/pagination.ts       Shared page/limit query validators
  lib/slugify.ts          Slug generator and regex escaping
  lib/storage.ts          Supabase Storage signed upload, metadata, signed download and cleanup
  middlewares/            errorHandler, notFound, validate, verifyToken (+ role guards)
  modules/auth/           Better Auth instance + Node handler
  modules/users/          Profile service, types, validation, /api/users/me routes
  modules/categories/     Category types, validation, service, controller, public and admin routes
  modules/sellerApplications/ Buyer application + admin review routes and workflow
  modules/products/       Seller lifecycle, public catalog queries, admin moderation
  modules/reviews/        Public verified review listing (create/update/delete in Phase 5)
  modules/creators/       Public creator profiles and featured creator aggregation
  modules/home/           Aggregated Home overview (featured, trending, recent, creators, reviews)
  modules/uploads/        imgBB proxy + signed seller product-file upload endpoint
  modules/health/         Health route (modular pattern example)
  modules/<name>/         routes, controller, service, validation per domain
  scripts/seed-admin.ts   Initial admin creation/promotion script
  types/express.d.ts      Express Request.user augmentation
```

## Deployment (Vercel)

- Root directory: this `server/` folder; `vercel.json` rewrites all paths to `api/index.ts`.
- Set every server environment variable in the Vercel project (never in code). `SERVER_URL` must be the public Vercel server URL so `verifyToken` can fetch `${SERVER_URL}/api/auth/jwks`; `BETTER_AUTH_URL` must be the public client URL (where `/api/auth/*` is proxied).
- MongoDB Atlas network access must allow Vercel (0.0.0.0/0 or Vercel IP ranges).
- CORS allows exactly `CLIENT_URL` with credentials.
