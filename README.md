# PixelMart — Server

**PixelMart** is a multi-vendor digital product marketplace for independent creators to sell downloadable digital goods (templates, UI kits, source code, graphics, e-books, presentation decks). This repository contains the **Express + TypeScript + MongoDB REST API**.

- **Live API:** https://pixelmart-server-rosy.vercel.app (health check: `/api/health`)
- **Live client:** https://pixelmart-client-opal.vercel.app
- **Client repository:** `../client` (Next.js App Router)
- **Design/feature docs:** `docs/features.md`, `docs/design.md`

## Key features

- Better Auth (email/password + Google) mounted on Express with the MongoDB adapter and JWT plugin
- Password recovery: Better Auth one-time reset links (single use, 60-minute expiry, other sessions revoked after reset) sent from your own Gmail address via Nodemailer (`service: "gmail"` + Google App Password), with Resend as a fallback when Gmail is not configured; no email verification
- JWT verification in Express using Better Auth's remote JWKS; reusable `verifyToken`, `verifyAdmin`, `verifySeller`, `verifyBuyer` middleware with live role/blocked checks from MongoDB
- Modular pattern: `src/modules/<name>/{routes,controller,service,validation}.ts`
- MongoDB collections: `users`, `sellerApplications`, `categories`, `products`, `orders`, `reviews` (Better Auth owns its own collections)
- Indexed queries and aggregation pipelines for storefront search/filter/sort/pagination and every dashboard statistic
- Seller applications with admin approval, product moderation with rejection reasons
- Stripe test-mode hosted Checkout initiated by Express: strict product-ID checkout payloads, database-only pricing, signed webhooks with re-fetched session verification, idempotent paid transitions and short-lived signed downloads
- Verified-purchase reviews: only buyers with a paid order can review; one per buyer per product, editable/deletable by the author, with product ratings recomputed from non-deleted reviews
- Role-scoped dashboards backed by MongoDB aggregation pipelines: buyer purchases/downloads/reviews overview, seller product/sales/earnings/reviews analytics with a 10% platform commission and 90% net share, and admin analytics, user management, order/payment audit and review moderation
- Supabase Storage private bucket with signed upload/download URLs for product files
- AI Finder (`POST /api/ai/recommend`): public, rate-limited endpoint that builds an approved-product shortlist from MongoDB with an aggregation, asks a server-only OpenAI-compatible LLM to rank up to three with reasons, validates the JSON and returns only products from the shortlist
- Buyer wishlist (`/api/wishlist`) embedded in `users.wishlist` with atomic duplicate prevention and stale-id pruning; public side-by-side comparison (`GET /api/products/compare`) for 1–3 approved products

## Tech stack & npm packages

| Package | Purpose |
| --- | --- |
| `express` 5, `typescript`, `tsx` | HTTP server and tooling |
| `mongodb` | Official MongoDB driver (shared client, serverless-safe caching) |
| `better-auth` + `@better-auth/mongo-adapter` | Authentication, JWT and JWKS plugins |
| `jose` | JWT verification against remote JWKS |
| `nodemailer` | Gmail SMTP delivery of password reset emails using a Google App Password |
| `zod` | Request validation and environment schema |
| `cors`, `helmet`, `cookie-parser` | CORS for the exact client origin, security headers, cookies |
| `express-rate-limit` | Rate limiting (AI endpoint and auth-sensitive routes) |
| `dotenv` | Local env loading |
| `stripe` | Stripe Node SDK: hosted Checkout Sessions, session re-fetch and webhook signature verification |
| `eslint`, `typescript-eslint`, `@eslint/js` | Linting |

Other SDK packages: `@supabase/supabase-js` (signed private storage URLs). AI recommendations call an OpenAI-compatible `/chat/completions` endpoint with the built-in `fetch` (no provider SDK). `AI_BASE_URL` / `AI_MODEL` default in code to `https://api.openai.com/v1` and `gpt-4o-mini`, while `.env.example` shows a Google Gemini OpenAI-compatible example — either endpoint works when the matching key and model are set.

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
| `NODE_ENV` | no | `development` / `production` / `test`; defaults to `production` when running on Vercel |
| `PORT` | no | Local port (default `5000`) |
| `SERVER_URL` | yes (production) | Public URL of this API. Used for the JWKS endpoint, Stripe webhook and Checkout return URL. Defaults to `http://localhost:5000` locally and derives from the Vercel deployment/production host on Vercel when unset |
| `CLIENT_URL` | yes (production) | Exact client origin allowed by CORS and used for Stripe cancel/result redirects. Defaults to `http://localhost:3000` locally |
| `MONGODB_URI` | yes (production) | MongoDB Atlas connection string. No default; database-backed routes fail cleanly without it |
| `MONGODB_DB_NAME` | no | Database name (default `pixelmart`) |
| `BETTER_AUTH_SECRET` | yes (production) | Long random secret for Better Auth (32+ characters). No default |
| `BETTER_AUTH_URL` | no | Public URL where Better Auth is reachable — the client origin, since `/api/auth/*` is proxied through Next.js (defaults to `CLIENT_URL`) |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | Google login | OAuth credentials; redirect URI `<BETTER_AUTH_URL>/api/auth/callback/google` |
| `EMAIL_USER` | password recovery | Full Gmail address that sends reset emails (`service: "gmail"`) |
| `EMAIL_PASS` | password recovery | 16-character Google App Password for `EMAIL_USER` (requires 2-Step Verification at https://myaccount.google.com/apppasswords; never the normal Gmail password; spaces in the displayed value are ignored) |
| `MAIL_FROM` | no | Optional display sender for Gmail, e.g. `"PixelMart" <youraddress@gmail.com>`. Defaults to `"PixelMart" <EMAIL_USER>`. For Gmail it must be the authenticated address or a verified "Send mail as" alias |
| `RESEND_API_KEY` | password recovery (fallback) | Resend HTTP API key used only when `EMAIL_USER`/`EMAIL_PASS` are not set. The default test sender only delivers to the Resend account owner's inbox until a domain is verified |
| `RESEND_FROM` | no | Sender used with Resend (e.g. `"PixelMart" <noreply@your-verified-domain.com>`). Defaults to `PixelMart <onboarding@resend.dev>` |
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
| `npm test` | Unit tests for earnings/monthly dashboard helpers, dashboard validation, checkout validation, server pricing, Stripe verification, idempotent webhooks, Stripe return redirect paths, download access, AI response parsing/validation, wishlist and comparison validation |
| `npm run seed:admin` | Create/promote the initial admin from `ADMIN_NAME`, `ADMIN_EMAIL`, `ADMIN_PASSWORD` |

## Response format

All JSON endpoints use:

```json
{ "success": true, "message": "Success", "data": {}, "meta": { "total": 0, "page": 1, "limit": 12, "totalPages": 1 } }
```

Errors use `{ "success": false, "message": "...", "errors": [...] }` with 400 validation, 401 missing/invalid/expired token, 403 wrong role/owner or blocked user, 404 missing resource, 409 conflict, 429 rate limited, 500 server error.

## Authentication & token verification flow (Better Auth JWT + JWKS)

1. **Issue:** The client calls Better Auth at the same-origin path `/api/auth/*`, which Next.js rewrites to Express (`/api/auth/*splat`). Cookies stay first-party on the client origin, so sessions survive reloads. Email/password and Google providers are enabled; the JWT plugin exposes `GET /api/auth/token` (15-minute signed JWT) and `GET /api/auth/jwks` (public keys). Better Auth owns its auth collections (`user`, `session`, `account`, `verification`, `jwks`) in the same MongoDB database. Email verification is disabled. Password recovery is handled by Better Auth: `POST /api/auth/request-password-reset` stores a single-use token for 60 minutes and emails a link from the configured Gmail mailbox via Nodemailer, or through Resend when Gmail is not configured (`sendResetPassword`); the link passes through `GET /api/auth/reset-password/:token?callbackURL=...` (proxied via the client origin) and redirects to the client `/reset-password?token=...` page. `POST /api/auth/reset-password` consumes the token, enforces the same password policy, revokes existing sessions (`revokeSessionsOnPasswordReset`) and returns a generic success for unknown emails to avoid account enumeration.
2. **Defaults:** Application profiles live in the separate `users` collection keyed by the Better Auth user id. `databaseHooks.user.create.after` creates the profile with `role: "buyer"` and `status: "active"` for every new user (email or Google); `findOrCreateUserProfile` lazily recreates a missing profile on first authenticated request. `role` and `status` are never accepted from registration, profile updates or any client payload. The password policy (6+ characters, at least one uppercase and one lowercase letter) is enforced in a Better Auth `hooks.before` middleware for both registration and password reset, and in the client forms.
3. **Send:** The client fetches a token from `/api/auth/token` and calls the Express API with `Authorization: Bearer <token>`.
4. **Verify signature:** `verifyToken` extracts the bearer token (401 if missing), and verifies its signature, `iss`, `aud` and expiry against Better Auth's remote JWKS endpoint (`${SERVER_URL}/api/auth/jwks`, cached with `jose`'s `createRemoteJWKSet`). JWT issuer and audience are both `BETTER_AUTH_URL`. Invalid or expired tokens return 401.
5. **Load live state:** After the JWT is verified, `sub` is used to load the application `users` document from MongoDB. If no profile exists → 401. If `status === "blocked"` → 403. Role and blocked status always come from the database, so admin changes apply immediately without waiting for token expiry.
6. **Authorize:** `req.user` is populated from the database document, never from client input. `verifyAdmin`, `verifySeller` and `verifyBuyer` (and `verifyAnyRole`) check the role and return 403 for the wrong role. Controllers additionally check resource ownership (e.g. seller owns product, buyer owns order) and return 403 on mismatch. `isLastActiveAdmin()` guards blocking or demoting the last active admin.
7. **Serverless:** The MongoDB client promise is cached on `globalThis` and reused across Vercel function invocations; the JWKS remote set is cached in module scope and refetched when an unknown `kid` appears.

### Auth and profile endpoints

| Endpoint | Auth | Purpose |
| --- | --- | --- |
| `/api/auth/*` | public | Better Auth handler (register, login, Google OAuth callback, session, token, JWKS, password recovery) |
| `POST /api/auth/request-password-reset` | public | Body `{ email, redirectTo }`; emails a single-use reset link (60-minute expiry) from the configured Gmail mailbox via Nodemailer (or Resend fallback). Always returns a generic success message |
| `GET /api/auth/reset-password/:token` | public | Verifies the emailed token and redirects to `redirectTo` with `?token=...` (or `?error=INVALID_TOKEN`) |
| `POST /api/auth/reset-password` | public | Body `{ newPassword, token }`; enforces the password policy, updates the credential, consumes the token and revokes existing sessions |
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
| `GET/POST /api/seller/products`, `GET/PATCH/DELETE /api/seller/products/:id`, `POST /api/seller/products/:id/archive`, `POST /api/seller/products/:id/restore` | seller | Ownership-checked seller product management. New products and edits to approved/rejected products are `pending`; products with sales can only be archived. Archived products can be unarchived back to their previous status. |
| `GET /api/admin/products`, `GET /api/admin/products/:id`, `PATCH /api/admin/products/:id/{approve,reject,archive,restore}`, `DELETE /api/admin/products/:id` | admin | Moderation with required rejection reason, archive, unarchive and delete |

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
| `GET /api/payments/stripe/return` | Stripe redirect (verified via Stripe API) | Browser return URL after hosted Checkout: re-fetches the session, validates `orderId`/`session_id` against the stored order, marks paid idempotently when Stripe reports paid and responds with HTTP 303 to the client result page |
| `POST /api/payments/stripe/confirm` | buyer | Success-page verification: re-fetches the stored Stripe session for a pending own order and marks it paid if Stripe says paid (idempotent) |

**Payment flow**

1. Cart is stored client-side as product IDs. The server never trusts client prices, totals or user IDs. `POST /api/orders/checkout` accepts only `{ productIds }` (strict Zod schema rejects any extra price/total fields with 400).
2. The server loads every product from MongoDB, requires `status: "approved"`, rejects the buyer's own products and products already owned in a paid order, and computes integer-cent `subtotal`, `discount` and `total` from database prices.
3. A `pending` order is inserted with a unique `orderId` (`PM-YYYYMMDD-XXXXXXXXXX`) and unique `payment.transactionId`, then a Stripe Checkout Session is created with line items derived from the verified prices, `client_reference_id: orderId`, metadata `{ orderId, transactionId, buyerId }`, `success_url` = `${SERVER_URL}/api/payments/stripe/return?orderId=...&session_id={CHECKOUT_SESSION_ID}` and `cancel_url` = `${CLIENT_URL}/payment/cancelled?...`.
4. When Stripe redirects the browser back to `GET /api/payments/stripe/return`, Express validates the query order id, loads the stored order, requires the `session_id` to match the stored Stripe session and **re-fetches** that session from Stripe (`stripe.checkout.sessions.retrieve`). It verifies the session against the order with the same amount/currency/metadata checks as the webhook, marks the order paid idempotently, increments `totalSales` at most once, then replies with HTTP **303** to `${CLIENT_URL}/payment/success?orderId=...` (or `303` to `/payment/failed` for an invalid, expired or failed return). Unsettled async payments are sent to the client success page, which polls the confirm endpoint.
5. When Stripe calls the Express webhook, the handler verifies the signature with `STRIPE_WEBHOOK_SECRET` on the raw request body, then **re-fetches** the session with `stripe.checkout.sessions.retrieve(sessionId)` and checks: order exists, session id matches the stored session, `mode === "payment"`, `payment_status === "paid"`, `amount_total === order.total`, `currency === "usd"`, `client_reference_id` and all metadata fields match. Any mismatch returns 400 and never marks paid.
6. Marking paid is an atomic guarded `findOneAndUpdate({ orderId, orderStatus: { $ne: "paid" } }, ...)`. Only the request that wins the transition increments `totalSales` on each purchased product via `bulkWrite`; duplicate webhook deliveries, return redirects or repeated confirmation polls return `alreadyPaid` and never increment sales twice. Order totals are also re-checked for integrity before transitions.
7. The client result pages (`/payment/success`, `/payment/failed`, `/payment/cancelled` on the Next.js app) fetch/confirm the order. The failed page only reloads the order; the cancelled page calls the buyer cancel endpoint. Failed or cancelled checkouts leave the order non-paid and never unlock downloads.
8. Downloads require a paid order owned by the requesting buyer and a product present in that order; the server then issues a 120-second Supabase signed URL with an attachment filename. `fileKey` is never exposed in any response.

**Stripe local setup (test mode):**

- Set `STRIPE_SECRET_KEY=sk_test_...` and `STRIPE_WEBHOOK_SECRET=whsec_...` in `server/.env` (never committed).
- Forward webhooks to Express: `stripe listen --forward-to localhost:5000/api/payments/stripe/webhook`, and copy the CLI's `whsec_...` into `STRIPE_WEBHOOK_SECRET`.
- In deployed environments create a Stripe webhook endpoint at `<SERVER_URL>/api/payments/stripe/webhook` subscribed to `checkout.session.completed`, `checkout.session.async_payment_succeeded`, `checkout.session.async_payment_failed` and `checkout.session.expired`.
- Use Stripe test card `4242 4242 4242 4242` with any future expiry and CVC. Without Stripe keys, checkout endpoints return a clear 503 "not configured" error. Locally, `SERVER_URL=http://localhost:5000` lets Stripe redirect back to the Express return route on the same machine; use a tunnel URL for `SERVER_URL` when testing with a remote browser.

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

Public verified reviews remain at `GET /api/products/:idOrSlug/reviews` (non-deleted reviews only). Every create, update, delete or admin moderation recomputes the product's `ratingAvg` and `ratingCount` from non-deleted reviews. Admin moderation soft-deletes the review with a required reason via `PATCH /api/admin/reviews/:id/remove`, keeping the row and buyer for the audit trail; the `reviews` collection stores `isDeleted`, `moderationReason`, `moderatedBy` and `moderatedAt`.

Create the first admin with `npm run seed:admin` after configuring `ADMIN_*` and MongoDB. The script creates the Better Auth user if needed and promotes its profile to active admin.

## Role-scoped dashboards (aggregation pipelines)

Every dashboard endpoint requires a Bearer JWT verified by `verifyToken` and the matching role guard (`verifyBuyer`, `verifySeller`, `verifyAdmin`). Identity always comes from the verified token's live database profile, never from client input; missing/invalid/expired tokens return 401, wrong roles and blocked accounts return 403. All lists return `{ data: [...], meta: { total, page, limit, totalPages } }`.

### Buyer (`/api/buyer`)

| Endpoint | Purpose |
| --- | --- |
| `GET /api/buyer/dashboard` | Own overview: paid order count, total spent, unique downloadable products, non-deleted review count, 5 recent paid purchases and 5 recently accessed downloads |

### Seller (`/api/seller`)

| Endpoint | Purpose |
| --- | --- |
| `GET /api/seller/dashboard` | Own product counts by status, all-time paid units/gross/commission/net, weighted average rating, a zero-filled 12-month gross vs net series and top 5 best-selling products |
| `GET /api/seller/sales` | Paginated paid line items for own products (`page`, `limit` up to 50) with order ID, product, date, quantity, gross, commission and net, plus all-time totals |
| `GET /api/seller/earnings` | All-time gross, 10% commission, 90% net and monthly earnings history (newest first) |
| `GET /api/seller/reviews` | Read-only, non-deleted verified reviews for own products (`productId`, `rating`, `page`, `limit`), returning summary counts and the seller's product options for filtering |

**Commission math:** `src/lib/earnings.ts` defines `PLATFORM_COMMISSION_RATE = 0.1`, `platformCommissionCents(gross) = Math.floor(gross * 0.1 + 0.5)` and `sellerNetCents = gross - commission`. The same formula is applied per paid line item in MongoDB with `$floor/$add/$multiply` so the sales table, earnings summary, chart and dashboard totals agree to the cent; commission plus net always equals gross. No payout automation is implemented.

### Admin (`/api/admin`)

| Endpoint | Purpose |
| --- | --- |
| `GET /api/admin/dashboard` | Platform totals (users by role, blocked users, products by status, pending seller applications, pending approvals, orders, paid orders, verified gross revenue), zero-filled 12-month verified revenue/paid-order series, 12-month registrations and top-8 category distribution |
| `GET /api/admin/users` | Paginated users (`q` matches name/email, `role`, `status`, `page`, `limit` up to 50) |
| `GET /api/admin/users/:id` | One user profile with role and status |
| `PATCH /api/admin/users/:id/role` | Change role among `buyer`, `seller`, `admin`; strict body `{ role }`. The last active admin cannot be demoted (409) |
| `PATCH /api/admin/users/:id/block` / `unblock` | Block or unblock an account; admins cannot block themselves and the last active admin cannot be blocked (409) |
| `GET /api/admin/orders` | Paginated orders (`q` matches order ID or buyer email, `status`, `page`, `limit`): items, totals, payment and order status, buyer reference |
| `GET /api/admin/orders/:orderId` | One order with the same projection; there is deliberately no endpoint to mark an order paid manually |
| `GET /api/admin/payments` | Paginated payment audit derived from embedded order payment data (`q` matches transaction ID, order ID or buyer email; `status`). Projection allowlists only `validationDetails.{sessionId,mode,status,paymentStatus,amountTotal,currency,livemode}` — no card data, secret keys, session URLs or payment intent IDs |
| `GET /api/admin/reviews` | Paginated reviews across all products (`status=active|removed|all`, default `active`; `productId`, `rating`, `q`) with buyer, product and moderation metadata |
| `PATCH /api/admin/reviews/:id/remove` | Soft-delete a review with a required `reason` (5–500 characters), record moderator/time and recalculate the product's rating; 409 if already removed |

**Monthly series:** `src/lib/monthly.ts` builds UTC `"YYYY-MM"` keys for the last 12 months and zero-fills aggregation rows so charts always receive 12 ascending points. Verified revenue counts only orders with `orderStatus: "paid"` and `payment.status: "paid"`; product performance and ratings are computed from MongoDB data, never hardcoded.

## AI Finder, wishlist and product comparison

### AI recommendations

| Endpoint | Auth | Purpose |
| --- | --- | --- |
| `POST /api/ai/recommend` | public, rate limited (15 requests / 10 minutes per IP) | Body is strictly `{ query }` (trimmed, 5–400 characters). Returns `{ query, summary, recommendations: [{ product, reason, matchScore }], shortlistSize }` with at most 3 ranked approved products |

Flow:

1. **Shortlist from MongoDB** (`buildShortlistPipeline` in `src/modules/ai/ai.service.ts`): the query is split into up to 12 lowercase keywords (short common words removed). An aggregation over `{ status: "approved" }` scores each keyword against the product name (weight 8), tags (6), category (4), seller name (3), short description (2) and full description (1), then blends rating (`ratingAvg * 0.75`) and popularity (`ln(totalSales + 1) * 0.5`). The top 20 are joined with category/seller lookups and serialised as `PublicProduct` objects. When no keyword matches, the quality terms still surface the strongest approved products.
2. **Ask the model** (`requestChatCompletion`): compact facts (id, name, category, short description, up to 10 tags, file type, effective/regular price, rating string, total sales) go to `${AI_BASE_URL}/chat/completions` with `model: AI_MODEL`, `Authorization: Bearer AI_API_KEY`, `response_format: { type: "json_object" }`, `max_completion_tokens: 800` and a 15-second `AbortSignal.timeout`. The system prompt requires JSON `{ summary, recommendations: [{ id, reason, matchScore }] }`, at most 3 unique shortlist ids, and forbids inventing products.
3. **Validate the response** (`src/modules/ai/ai.parser.ts`): strips optional markdown fences, extracts the JSON object/array, keeps only ids present in the shortlist, drops duplicates and missing reasons, caps at 3 recommendations, truncates reasons to 240 characters and summary to 280, and clamps `matchScore` to an integer 0–100 (or `null` if omitted). Returned `product` objects always come from MongoDB, never from the model.
4. **Errors:** missing `AI_API_KEY` or provider 429 → 503; unreachable provider, non-OK provider response, empty content or unparseable/structurally invalid JSON → 502; provider timeout → 504; validation failure → 400; rate limit → 429. With no approved products in MongoDB the endpoint returns an empty recommendation list and an explanatory summary without calling the model.

`AI_API_KEY` is only read from the server environment. The public client calls `/api/ai/recommend` (it never contacts the model provider) and adds its own 20-second client timeout.

### Wishlist

All wishlist routes require `verifyToken` + `verifyBuyer` and read/write `users.wishlist: ObjectId[]` (no extra collection). Blocked accounts and other roles receive 403.

| Endpoint | Auth | Purpose |
| --- | --- | --- |
| `GET /api/wishlist` | buyer | Saved approved products (`items`, newest saved first) and the current id list (`wishlist`). Ids that are missing or no longer approved are pruned from the user document with `$pullAll` |
| `POST /api/wishlist` | buyer | Strict body `{ productId }`. The product must be `approved` (404 otherwise). `updateOne({ _id, wishlist: { $ne: productId } }, { $addToSet: ... })` makes duplicate prevention atomic and the call idempotent; returns `{ productId, added, wishlist }` |
| `DELETE /api/wishlist/:productId` | buyer | Idempotent `$pull`; returns `{ productId, removed, wishlist }` |

`GET /api/users/me` includes the buyer's saved product ids as `wishlist` so the client can show saved state immediately.

### Product comparison

| Endpoint | Auth | Purpose |
| --- | --- | --- |
| `GET /api/products/compare?ids=<id>,<id>,<id>` | public | Accepts a comma-separated `ids` query value with 1–3 unique Mongo ObjectIds (lowercased). Returns `{ items, missingIds }`: approved `PublicProduct` objects in requested order, plus requested ids that were not found or not approved |

The route is mounted before `GET /api/products/:idOrSlug` so `compare` is never parsed as a product identifier. Invalid, empty, duplicate or more-than-three ids return 400. Comparison facts always come fresh from MongoDB; the client only stores selected product summaries (id, name, slug, thumbnail) in `localStorage`.

## Project structure

```
vercel.json               Sets framework: express (no rewrites needed)
src/
  app.ts                  Express app + default export (Vercel Express entry): security, CORS, Better Auth mount, parsers, routes, handlers
  index.ts                Local server bootstrap (connects MongoDB, ensureIndexes, listens)
  config/env.ts           Zod-validated environment
  config/db.ts            Shared MongoDB client/db with serverless-safe caching
  config/auth.ts          Better Auth base URL and server URL helpers
  config/indexes.ts       Idempotent application index creation (users, categories, sellerApplications, products, orders, reviews)
  lib/apiError.ts         ApiError helpers
  lib/apiResponse.ts      sendSuccess, sendError, pagination meta
  lib/earnings.ts         10% platform commission helpers and matching MongoDB aggregation expression
  lib/monthly.ts          UTC month keys, window starts, labels and zero-filled series helper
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
  modules/products/       Seller lifecycle, public catalog queries, public comparison, admin moderation
  modules/wishlist/       Buyer-only wishlist list/add/remove on embedded users.wishlist (/api/wishlist)
  modules/ai/             AI Finder validation, shortlist aggregation, provider call and response parsing (/api/ai/recommend)
  modules/orders/         Server-priced checkout, quotes, buyer orders, downloads and idempotent payment transitions
  modules/payments/       Stripe raw-body webhook handler and success-page confirmation
  modules/reviews/        Public verified reviews + buyer verified-purchase review CRUD
  modules/buyer/          Buyer dashboard overview aggregation (/api/buyer)
  modules/seller/         Seller dashboard, sales, earnings and read-only reviews (/api/seller)
  modules/admin/          Admin dashboard, users, orders, payments and review moderation (/api/admin)
  modules/creators/       Public creator profiles and featured creator aggregation
  modules/home/           Aggregated Home overview (featured, trending, recent, creators, reviews)
  modules/uploads/        imgBB proxy + signed seller product-file upload endpoint
  modules/health/         Health route (modular pattern example)
  modules/<name>/         routes, controller, service, validation per domain
  scripts/seed-admin.ts   Initial admin creation/promotion script
  tests/payments.test.ts  Checkout/pricing/Stripe verification/idempotency/download access tests
  tests/dashboard.test.ts Commission/monthly helpers and dashboard validation schema tests
  tests/phase7.test.ts    AI recommendation parsing, keyword extraction, wishlist and comparison validation tests
  types/express.d.ts      Express Request.user augmentation
```

## Deployment (Vercel)

1. **MongoDB Atlas:** create a cluster and database user, copy the SRV connection string into `MONGODB_URI`, and allow Vercel to connect (Atlas Network Access `0.0.0.0/0` or Vercel IP ranges). Indexes are created automatically on first server start/cold start (`ensureIndexes`).
2. **Vercel project:** import this repository with root directory `server/`. The included `vercel.json` sets `"framework": "express"`; Vercel detects the default export in `src/app.ts` and runs the whole Express app as one function (no `api/` directory or path rewrites). Keep the default Node.js runtime (20+); the existing `npm run build` type-checks/compiles the project.
3. **Environment variables:** add every required variable from the table above in **Project → Settings → Environment Variables** for Production (and Preview if used). Do not copy `NODE_ENV`, `PORT`, or local `localhost` URLs from your local `.env` into Vercel:
   - `MONGODB_URI`, `MONGODB_DB_NAME` (optional)
   - `SERVER_URL` = the public Vercel API URL (no trailing slash), used for `${SERVER_URL}/api/auth/jwks` and Stripe webhook references. When omitted on Vercel the server derives it from `VERCEL_PROJECT_PRODUCTION_URL` (production) or `VERCEL_URL` (preview).
   - `CLIENT_URL` = the deployed client origin (no trailing slash; live: `https://pixelmart-client-opal.vercel.app`); CORS and Better Auth trusted origins allow exactly this origin with credentials
   - `BETTER_AUTH_SECRET` (32+ random characters) and `BETTER_AUTH_URL` = the deployed client origin (auth routes are proxied there through Next.js; live: `https://pixelmart-client-opal.vercel.app`)
   - `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` (optional, enables Google login)
   - Password recovery email: `EMAIL_USER` (full Gmail address), `EMAIL_PASS` (Google App Password, not the normal account password), and optionally `MAIL_FROM="PixelMart <youraddress@gmail.com>"`. As a fallback, `RESEND_API_KEY` (plus `RESEND_FROM` after verifying a domain) works without Gmail credentials. Add these in Vercel **before** redeploying so the running function picks them up
   - `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_BUCKET` (private bucket)
   - `IMGBB_API_KEY` (optional profile image uploads), `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `AI_API_KEY`, `AI_BASE_URL`, `AI_MODEL`
4. **Deploy**, then verify `GET https://<server-url>/api/health` returns `{ success: true }`, `GET https://<server-url>/` returns the API banner, and `GET https://<server-url>/api/auth/jwks` returns a key set. If landing on any route returns 404/504, confirm the project root is `server/` and `vercel.json` is present.
5. **Stripe webhook:** in Stripe (test mode) add an endpoint `https://<server-url>/api/payments/stripe/webhook` subscribed to `checkout.session.completed`, `checkout.session.async_payment_succeeded`, `checkout.session.async_payment_failed` and `checkout.session.expired`; copy its signing secret into `STRIPE_WEBHOOK_SECRET` and redeploy. Checkout sets `success_url` to `https://<server-url>/api/payments/stripe/return?...` (Express verifies and marks paid, then sends HTTP 303 to the client result page) and `cancel_url` from `CLIENT_URL`, so both `SERVER_URL` and `CLIENT_URL` must be the deployed public URLs with no trailing slash.
6. **Supabase Storage:** create the private bucket named by `SUPABASE_BUCKET` (default `pixelmart-private`). The browser uploads product files directly with signed upload URLs (`POST /api/uploads/product-file/sign`); downloads use 120-second signed URLs. No file bytes pass through Vercel.
7. **Google OAuth:** add `https://<client-url>/api/auth/callback/google` as an authorized redirect URI in Google Cloud Console when Google login is enabled (live: `https://pixelmart-client-opal.vercel.app/api/auth/callback/google`).
8. **Seed the first admin:** run `npm run seed:admin` locally (or via any Node environment) with `MONGODB_URI` and `ADMIN_NAME`/`ADMIN_EMAIL`/`ADMIN_PASSWORD` pointing at the production database. It creates/promotes the Better Auth user as an active admin. Change the seeded password after verification if needed.
9. **Client linkage:** set the client's `NEXT_PUBLIC_API_URL` to `https://<server-url>` and `NEXT_PUBLIC_SITE_URL` to the client URL, redeploy the client, and confirm CORS by loading the storefront from the client origin. The client README covers its own deployment checklist.
