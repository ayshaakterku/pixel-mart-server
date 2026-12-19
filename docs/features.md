# PixelMart — Feature & Flow Map

This document translates `REQUIREMENTS.md` and `AGENTS.md` into concrete user flows and data rules. `REQUIREMENTS.md` always wins if anything here conflicts.

## 1. Roles

| Role | How it is obtained | Can do |
| --- | --- | --- |
| `buyer` | Default for every new email/Google registration | Browse, buy, download, review purchased products, wishlist, compare, apply to become a seller |
| `seller` | Admin approves a seller application (role changes from `buyer`) | Everything a buyer can do except reviewing own products, plus manage own products and see own sales/earnings/reviews |
| `admin` | Seeded from environment variables only | Moderation of users, seller applications, products, orders, payments, reviews, categories; platform statistics |

Rules:

- `role` and `status` are never accepted from registration, profile update or any other client payload.
- Every protected API request loads the user from MongoDB, checks `status !== "blocked"`, then checks role/ownership.
- 401 = missing/invalid/expired token. 403 = wrong role, wrong owner, blocked account.
- The last active admin cannot be blocked or demoted.
- Blocked users lose every authenticated action immediately.

## 2. Auth flow (Better Auth + JWT)

1. Client uses Better Auth (`emailAndPassword` + `google` + `jwt` plugin) against the Express-mounted `/api/auth/*` handler.
2. Better Auth stores its own collections in MongoDB and issues a JWT.
3. Client sends `Authorization: Bearer <token>` to Express APIs.
4. Express verifies the JWT signature and claims against Better Auth's JWKS endpoint (`/api/auth/jwks`), then loads the user from the `users` collection to read the live `role` and `status`.
5. Client session state comes from Better Auth (`useSession`); protected routes show a skeleton while the session is loading so a logged-in user is never redirected to Login on reload.

Registration validation: name, email, photo URL optional (direct link or imgbb upload), password min 6 chars with at least one uppercase and one lowercase. No email verification, no forgot-password.

Login redirects: by role dashboard, or back to the intended path (`?next=/product/...` or `/checkout`) when present.

## 3. Public storefront

### Home `/`
- Hero: editorial heading, search (name, creator, software, asset type) that submits to `/explore?q=...`, CTA to Explore, and a visual bento preview of asset types (templates, UI kits, code, graphics, e-books, decks).
- AI Finder panel: buyer describes a need, server shortlists approved products and ranks them via LLM.
- Featured Products: 6 approved products (`.limit(6)` in MongoDB).
- Trending: approved products sorted by `totalSales` desc.
- Featured Creators: sellers with approved product counts.
- Why PixelMart: secure purchase, instant download, creator tools, transparent product info.
- Customer Reviews: 4 real reviews with reviewer name, rating, comment, product.
- Recently Added, How It Works, Become a Seller CTA.
- All sections are data-driven (aggregation pipelines / queries), no hardcoded content lists.

### Explore `/explore`
- Only `approved` products. URL-driven state: `q`, `category`, `minPrice`, `maxPrice`, `rating`, `fileType`, `sort`, `page`, `limit`.
- Server-side search across name, description, tags; filters and sorting combined in one aggregation `$match`/`$sort`; response includes `total`, `page`, `totalPages`, `limit`.
- Sort: `price_asc`, `price_desc`, `newest`, `best_selling`.
- Editable search box on the page; loading skeletons; empty state with reset action.

### Product details `/product/[id]`
- Approved product only (public). Shows name, category, short/full description, thumbnail, previews, price, discount price, seller (link to public seller profile), average rating, verified reviews, file type/size, tags, last updated.
- Actions: Buy Now (adds to cart then goes to checkout), Add to Cart. Guests → `/login?next=/product/[id]`.
- Only buyers may purchase. Sellers/admins see an informational note.
- Order summary: subtotal, discount, final amount.

### Reviews
- Review requires a paid order containing the product by the logged-in buyer.
- One review per buyer per product. Verified editable/deletable own review.
- Seller cannot review own product. Soft deletion by admin with moderation reason.

### Seller application `/become-seller`
- Public landing explaining the program. Application form requires login (buyer only).
- Fields: store name, description, experience/portfolio links, phone. Status view: Pending / Approved / Rejected with reason.
- Admin approval changes role to `seller` immediately. Pending/rejected buyers see no seller dashboard navigation.

### Static/content pages
- `/about`, `/contact` (stores messages? No — contact form posts to `/api/contact` and server logs/emails are out of scope; show direct contact info plus validated form that returns success), `/privacy`, `/terms`, `/unauthorized`, `not-found.tsx`, `loading.tsx`, `error.tsx`.

## 4. Cart, checkout and payment

1. Cart is reactive client-side state (`localStorage`, quantity always 1). Prices are informational; the server is the source of truth.
2. Checkout calls `POST /api/orders/quote` (product IDs only) to show server-verified subtotal, discount and total without creating an order.
3. `POST /api/orders/checkout` accepts only product IDs. The server loads products, requires approved and purchasable items, computes subtotal, discount and total in integer cents (USD), checks the buyer does not already own the product, creates a `pending` order with a unique `orderId` and `transactionId`.
4. Server creates a Stripe Checkout Session (line items derived from database prices, currency `usd`, metadata `orderId`/`transactionId`) with `success_url` and `cancel_url` pointing to the client, and returns the hosted Checkout URL.
5. Client redirects to Stripe Checkout.
6. Stripe redirects back to the client result page and calls the Express webhook. Express verifies the webhook signature and re-fetches the Checkout Session from Stripe, checking amount, currency and metadata. On success it atomically marks the order paid once (`updateOne` with `payment.status: "pending"` guard), increments `totalSales` for each product, and the result page polls/fetches the order to confirm. Duplicate webhooks are idempotent.
7. Webhook retries and repeated confirmation calls are idempotent: already-paid orders do not increment sales again.
8. Payment result pages: `/payment/success` calls `POST /api/payments/stripe/confirm` (server re-fetches the stored session, idempotent), clears the local cart once paid and shows the order summary with download buttons; `/payment/failed` and `/payment/cancelled` show friendly recovery actions and keep the cart. Auth redirects preserve the full path and query string.
9. Downloads: `POST /api/orders/:orderId/products/:productId/download-url` verifies auth, buyer owns order, order is paid, then issues a 120-second Supabase signed URL for the private file. Never expose the storage key.
10. Reviews: the product page review panel and `/dashboard/buyer/reviews` use the buyer-only review eligibility/CRUD endpoints; only buyers with a paid order can create, edit or delete their own single review, and product ratings refresh from non-deleted reviews.

## 5. Dashboards

Shared shell: dark ink sidebar (collapsible on mobile with sheet), top bar with page title + profile menu, content area full-width max-w-7xl, role-specific navigation only. Client layout waits for session before redirecting; server returns 401/403 for wrong role.

### Buyer `/dashboard/buyer`
- Overview: total purchases, total spent, downloadable products count, reviews count, 5 recent purchases, 5 recently accessed downloads with secure re-download (`GET /buyer/dashboard`, aggregation).
- `/purchases`: own orders table (Order ID, date, products, total, payment status, order status, details, secure download).
- `/reviews`: list own reviews, create for eligible purchases, edit, delete.
- `/wishlist`: optional feature, not implemented in Phase 6.
- `/profile`: name, email, photo, phone, bio; role/status read-only.

### Seller `/dashboard/seller`
- Overview: product counts by status, total sales, gross/commission/net earnings, average rating, monthly sales/earnings charts, best sellers (aggregations).
- `/products/add`: form with category dropdown from active categories, descriptions, thumbnail, previews, product file (direct-to-Supabase signed upload), price, discount price, tags, file type, file size. Saves as `pending`. Only private storage key is stored.
- `/products`: own products table (name, category, price, sales, rating, status, created date, rejection reason) with view/edit/archive/delete. Significant edits reset status to `pending`.
- `/products/[id]/edit`: update own product; price/name/category/description/file changes re-enter moderation.
- `/sales`: paid order line items for own products (order ID, product, date, quantity, gross, 10% commission rounded per item, net).
- `/earnings`: gross, commission (10%), net (90%), monthly history from verified paid orders (no payouts).
- `/reviews`: read-only reviews for own products, filter by product and rating.
- `/profile`: photo, bio, contact, public profile preview with approved listings.

### Admin `/dashboard/admin`
- Overview: total users, sellers, buyers, products, pending approvals, orders, verified gross revenue; charts for monthly sales/revenue, registrations, category distribution (aggregations).
- `/users`: paginated users table; view, change role (within three roles), block/unblock; last active admin protection.
- `/sellers`: seller applications review; approve (role → seller) / reject with reason.
- `/products`: all products paginated; view, approve, reject (reason required), archive, delete.
- `/orders`: all orders; search by order ID/buyer email, filter by status, details. No manual mark-paid.
- `/payments`: transaction ID, order ID, buyer, gateway, amount, status, validation date, allowlisted non-sensitive validation details; search/filter. No sensitive gateway secrets or card data.
- `/reviews`: all reviews (active/removed/all); soft-delete with required moderation reason, mark moderator/time and recalculate product rating.
- `/categories`: CRUD categories (needed for Add Product category dropdown). Six application collections only; categories embed nothing extra.

## 6. AI recommendations

- `POST /api/ai/recommend` (rate-limited, auth optional): body `{ query }`.
- Server builds a shortlist of approved products from MongoDB (keyword match on query/tags/category, fallback top approved by sales, capped ~20), sends compact product facts to an OpenAI-compatible LLM API with a prompt to rank and explain.
- Model returns JSON `{ recommendations: [{ id, reason, matchScore }], summary }`. Server keeps only IDs present in the shortlist.
- Timeout handling, graceful failure message, loading state in UI. API key only in server env.

## 7. Optional features

- **Wishlist**: embedded `wishlist: ObjectId[]` in `users`, no duplicates (`$addToSet`), toggle from product card/details, buyer dashboard page.
- **Comparison**: compare up to 3 products (price, category, file type, rating, seller, sales). Client-side IDs stored in localStorage; facts fetched from server via `GET /api/products/compare?ids=...`.

## 8. Data model (six application collections)

- `users`: name, email, image, phone, bio, role, status, wishlist[], timestamps. Better Auth collections separate.
- `sellerApplications`: userId, storeName, description, phone, portfolioUrl, status (`pending|approved|rejected`), rejectionReason, reviewedBy, reviewedAt, timestamps.
- `categories`: name, slug (unique), isActive, timestamps.
- `products`: name, slug (unique), shortDescription, description, categoryId, sellerId, thumbnail, previews[], price (integer, USD cents), discountPrice (integer, USD cents | null), tags[], fileType, fileSize, fileKey (private storage key, never returned to clients), status (`pending|approved|rejected|archived`), rejectionReason, reviewedBy, reviewedAt, totalSales, ratingAvg, ratingCount, timestamps.
- `orders`: orderId, buyerId, items[{ productId, sellerId, name, price, quantity, subtotal, discount, finalAmount }], subtotal, discount, total, payment{ gateway, transactionId, status, validatedAt, validationDetails(masked), gatewayPageUrl }, orderStatus (`pending|paid|failed|cancelled`), timestamps.
- `reviews`: productId, buyerId, orderId, rating, comment, isDeleted, moderationReason, moderatedBy, moderatedAt, timestamps. Unique index `(productId, buyerId)`; soft-delete keeps history and recomputes rating excluding deleted.

## 9. API surface (prefix `/api`)

- `GET /health`
- `/auth/*` Better Auth handler
- `GET /products` (public, approved only, search by product text or creator name, filter/sort/pagination), `GET /products/:idOrSlug` (approved only), `GET /products/:idOrSlug/reviews` (public verified reviews), `GET /products/compare`
- `GET /seller/products` (seller owner, paginated), `POST /seller/products` (seller owner, saved as pending), `GET /seller/products/:id`, `PATCH /seller/products/:id` (major edits resubmit to pending), `POST /seller/products/:id/archive`, `DELETE /seller/products/:id`
- `POST /uploads/image` (imgBB proxy for profile/catalog images), `POST /uploads/product-file/sign` (seller only: returns a signed direct-upload URL and storage key for the private bucket)
- `POST /reviews` (buyer with paid order), `PATCH /reviews/:id`, `DELETE /reviews/:id` (author only), `GET /reviews/me`, `GET /reviews/eligible`, `GET /reviews/eligibility?productId=`
- `POST /seller-applications`, `GET /seller-applications/me`
- `GET /categories` (active only); admin: `GET /admin/categories`, `POST /admin/categories`, `PATCH /admin/categories/:id`, `DELETE /admin/categories/:id`
- Admin seller review: `GET /admin/seller-applications`, `PATCH /admin/seller-applications/:id/approve`, `PATCH /admin/seller-applications/:id/reject`
- Admin product moderation: `GET /admin/products`, `GET /admin/products/:id`, `PATCH /admin/products/:id/approve`, `PATCH /admin/products/:id/reject` (reason required), `PATCH /admin/products/:id/archive`, `DELETE /admin/products/:id`
- `POST /orders/checkout`, `POST /orders/quote`, `GET /orders/mine`, `GET /orders/:id`, `POST /orders/:orderId/cancel`, `POST /orders/:orderId/products/:productId/download-url`, Stripe webhook `POST /payments/stripe/webhook`, session confirmation `POST /payments/stripe/confirm`
- `GET /home` (implemented: aggregated Home overview)
- `GET /creators/:id` (implemented: public active creator profile + approved products)
- Dashboard APIs use `verifyToken` + role guard and read the live role/status from MongoDB:
  - Buyer: `GET /buyer/dashboard`
  - Seller: `GET /seller/dashboard`, `GET /seller/sales` (`page`, `limit`), `GET /seller/earnings`, `GET /seller/reviews` (`productId`, `rating`, `page`, `limit`)
  - Admin: `GET /admin/dashboard`; users `GET /admin/users` (`q`, `role`, `status`, paginated), `GET /admin/users/:id`, `PATCH /admin/users/:id/role` (strict `{ role }`), `PATCH /admin/users/:id/block`, `PATCH /admin/users/:id/unblock`; orders `GET /admin/orders` (`q`, `status`, paginated), `GET /admin/orders/:orderId`; payments `GET /admin/payments` (`q`, `status`, paginated; safe validation fields only); reviews `GET /admin/reviews` (`status=active|removed|all`, `productId`, `rating`, `q`, paginated), `PATCH /admin/reviews/:id/remove` (strict `{ reason }` 5–500 characters, soft-delete + rating recalculation)
- Planned optional/AI endpoints: `/wishlist` toggle/list, `POST /ai/recommend`, `GET /products/compare?ids=...`
- `GET /users/me`, `PATCH /users/me`

Every list endpoint returns `{ success: true, data: [...], meta: { total, page, limit, totalPages } }`.
