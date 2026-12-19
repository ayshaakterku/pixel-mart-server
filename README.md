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
- Stripe test-mode hosted Checkout initiated by Express: strict product-ID checkout payloads, database-only pricing, signed webhooks with re-fetched session verification, idempotent paid transitions and short-lived signed downloads
- Verified-purchase reviews: only buyers with a paid order can review; one per buyer per product, editable/deletable by the author, with product ratings recomputed from non-deleted reviews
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
| `stripe` | Stripe Node SDK: hosted Checkout Sessions, session re-fetch and webhook signature verification |
| `eslint`, `typescript-eslint`, `@eslint/js` | Linting |

Other SDK packages: `@supabase/supabase-js` (signed private storage URLs). The LLM client for AI recommendations is added with the AI phase.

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
| `npm test` | Unit tests for checkout validation, server pricing, Stripe verification, idempotent webhooks and download access |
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

## Checkout, Stripe payments and secure downloads

All checkout and payment routes require an active **buyer** Bearer JWT (`verifyToken` + `verifyBuyer`). Blocked accounts and other roles receive 403.

| Endpoint | Auth | Purpose |
| --- | --- | --- |
| `POST /api/orders/quote` | buyer | Server-validated order summary for the checkout page. Body is strictly `{ productIds }`; rejected if a product is missing/unapproved/own/already owned |
| `POST /api/orders/checkout` | buyer | Recalculates prices from MongoDB, creates a `pending` order with unique `orderId` and `payment.transactionId`, creates a hosted Stripe Checkout Session and returns `{ order, checkoutUrl }` |
| `GET /api/orders/mine` | buyer | Buyer's own orders, newest first (`status`, `page`, `limit`), paginated |
| `GET /api/orders/:orderId` | buyer | One own order; 403 for another buyer's order |
| `POST /api/orders/:orderId/cancel` | buyer | Cancels a pending order when the buyer abandons hosted Checkout; expires the Stripe session and returns `cancelled`. If Stripe already shows the session paid, the order is fulfilled instead |
| `POST /api/orders/:orderId/products/:productId/download-url` | buyer | Returns a short-lived (120s) Supabase signed download URL only for the owning buyer, a paid order and a product in that order |
| `POST /api/payments/stripe/webhook` | Stripe signature | Raw-body webhook (mounted before `express.json()`); verifies `Stripe-Signature`, re-fetches the Checkout Session, validates it against the order, then marks paid idempotently |
| `POST /api/payments/stripe/confirm` | buyer | Success-page verification: re-fetches the stored Stripe session for a pending own order and marks it paid if Stripe says paid (idempotent) |

**Payment flow**

1. Cart is stored client-side as product IDs. The server never trusts client prices, totals or user IDs. `POST /api/orders/checkout` accepts only `{ productIds }` (strict Zod schema rejects any extra price/total fields with 400).
2. The server loads every product from MongoDB, requires `status: "approved"`, rejects the buyer's own products and products already owned in a paid order, and computes integer-cent `subtotal`, `discount` and `total` from database prices.
3. A `pending` order is inserted with a unique `orderId` (`PM-YYYYMMDD-XXXXXXXXXX`) and unique `payment.transactionId`, then a Stripe Checkout Session is created with line items derived from the verified prices, `client_reference_id: orderId`, metadata `{ orderId, transactionId, buyerId }`, `success_url` = `${CLIENT_URL}/payment/success?orderId=...&session_id={CHECKOUT_SESSION_ID}` and `cancel_url` = `${CLIENT_URL}/payment/cancelled?...`. Stripe's hosted page redirects the browser back to the client result page.
4. When Stripe calls the Express webhook, the handler verifies the signature with `STRIPE_WEBHOOK_SECRET` on the raw request body, then **re-fetches** the session with `stripe.checkout.sessions.retrieve(sessionId)` and checks: order exists, session id matches the stored session, `mode === "payment"`, `payment_status === "paid"`, `amount_total === order.total`, `currency === "usd"`, `client_reference_id` and all metadata fields match. Any mismatch returns 400 and never marks paid.
5. Marking paid is an atomic guarded `findOneAndUpdate({ orderId, orderStatus: { $ne: "paid" } }, ...)`. Only the request that wins the transition increments `totalSales` on each purchased product via `bulkWrite`; duplicate webhook deliveries or repeated confirmation polls return `alreadyPaid` and never increment sales twice. Order totals are also re-checked for integrity before transitions.
6. The client result pages (`/payment/success`, `/payment/failed`, `/payment/cancelled` on the Next.js app) fetch/confirm the order. Failed or cancelled checkouts leave the order non-paid and never unlock downloads.
7. Downloads require a paid order owned by the requesting buyer and a product present in that order; the server then issues a 120-second Supabase signed URL with an attachment filename. `fileKey` is never exposed in any response.

**Stripe local setup (test mode):**

- Set `STRIPE_SECRET_KEY=sk_test_...` and `STRIPE_WEBHOOK_SECRET=whsec_...` in `server/.env` (never committed).
- Forward webhooks to Express: `stripe listen --forward-to localhost:5000/api/payments/stripe/webhook`, and copy the CLI's `whsec_...` into `STRIPE_WEBHOOK_SECRET`.
- In deployed environments create a Stripe webhook endpoint at `<SERVER_URL>/api/payments/stripe/webhook` subscribed to `checkout.session.completed`, `checkout.session.async_payment_succeeded`, `checkout.session.async_payment_failed` and `checkout.session.expired`.
- Use Stripe test card `4242 4242 4242 4242` with any future expiry and CVC. Without Stripe keys, checkout endpoints return a clear 503 "not configured" error.

## Verified-purchase reviews

Reviews are only accepted from active buyers with a paid order containing the product; sellers cannot review their own products, and the unique `(productId, buyerId)` index enforces one review per buyer per product.

| Endpoint | Auth | Purpose |
| --- | --- | --- |
| `POST /api/reviews` | buyer | Create a review `{ productId, rating 1-5, comment }` for a paid product |
| `GET /api/reviews/me` | buyer | Paginated list of the buyer's own active reviews with product details |
| `GET /api/reviews/eligible` | buyer | Paid products the buyer can still review (no existing review) |
| `GET /api/reviews/eligibility?productId=` | buyer | Review panel state for one product: `canReview`, `hasPurchased`, `hasReview`, own `review` and a human-readable reason |
| `PATCH /api/reviews/:id` | buyer (owner) | Edit own review rating/comment; 403 for another buyer |
| `DELETE /api/reviews/:id` | buyer (owner) | Delete own review; 403 for another buyer |

Public verified reviews remain at `GET /api/products/:idOrSlug/reviews` (non-deleted reviews only). Every create, update or delete recomputes the product's `ratingAvg` and `ratingCount` from non-deleted reviews. Admin moderation (soft delete with required reason) arrives with the admin dashboard phase; the `reviews` documents already carry `isDeleted`, `moderationReason`, `moderatedBy` and `moderatedAt` fields.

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
  lib/stripe.ts           Lazy Stripe server client and webhook secret guards
  middlewares/            errorHandler, notFound, validate, verifyToken (+ role guards)
  modules/auth/           Better Auth instance + Node handler
  modules/users/          Profile service, types, validation, /api/users/me routes
  modules/categories/     Category types, validation, service, controller, public and admin routes
  modules/sellerApplications/ Buyer application + admin review routes and workflow
  modules/products/       Seller lifecycle, public catalog queries, admin moderation
  modules/orders/         Server-priced checkout, quotes, buyer orders, downloads and idempotent payment transitions
  modules/payments/       Stripe raw-body webhook handler and success-page confirmation
  modules/reviews/        Public verified reviews + buyer verified-purchase review CRUD
  modules/creators/       Public creator profiles and featured creator aggregation
  modules/home/           Aggregated Home overview (featured, trending, recent, creators, reviews)
  modules/uploads/        imgBB proxy + signed seller product-file upload endpoint
  modules/health/         Health route (modular pattern example)
  modules/<name>/         routes, controller, service, validation per domain
  scripts/seed-admin.ts   Initial admin creation/promotion script
  tests/payments.test.ts  Checkout/pricing/Stripe verification/idempotency/download access tests
  types/express.d.ts      Express Request.user augmentation
```

## Deployment (Vercel)

- Root directory: this `server/` folder; `vercel.json` rewrites all paths to `api/index.ts`.
- Set every server environment variable in the Vercel project (never in code). `SERVER_URL` must be the public Vercel server URL so `verifyToken` can fetch `${SERVER_URL}/api/auth/jwks`; `BETTER_AUTH_URL` must be the public client URL (where `/api/auth/*` is proxied).
- MongoDB Atlas network access must allow Vercel (0.0.0.0/0 or Vercel IP ranges).
- CORS allows exactly `CLIENT_URL` with credentials.
