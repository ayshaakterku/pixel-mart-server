# PixelMart — Design Specification

Approved direction: **Option A — "Paper & Ink Studio"** (chosen for warmth, readability, and distance from the reference site and typical course projects). Option B is kept for reference only.

## 1. Design options considered

### Option A — Paper & Ink Studio (chosen)

An editorial, print-inspired marketplace. Warm paper background, ink-charcoal type, a single ember accent, serif display headings paired with a clean grotesk body. Product cards feel like gallery plates: thin warm borders, crisp 16:10 thumbnails, calm hover lift. Dashboards use an ink-dark sidebar with paper content for clear orientation.

- Mood: creative studio, trustworthy, tactile, premium but approachable.
- Best for: long-form product descriptions, reviews, dashboards with lots of tabular data.
- Distinct from reference (plain white/purple SaaS landing) and from common dark-neon course projects.

### Option B — Midnight Vault (rejected)

Dark navy surfaces with electric lime accents, glassy cards, Space Grotesk display, and glow effects. Striking but harder to keep readable across dense admin tables and less differentiated from typical crypto/AI templates.

## 2. Tokens (Option A)

Defined in `client/app/globals.css` via Tailwind v4 `@theme` and CSS variables. All colors are OKLCH.

| Token | Light value | Purpose |
| --- | --- | --- |
| `--background` | `oklch(0.965 0.014 84)` | Warm paper page background |
| `--foreground` | `oklch(0.235 0.012 55)` | Ink text |
| `--card` | `oklch(0.995 0.004 84)` | Card / surface |
| `--muted` | `oklch(0.93 0.018 82)` | Sand tint for muted surfaces |
| `--muted-foreground` | `oklch(0.47 0.02 62)` | Secondary text (AA on paper) |
| `--primary` | `oklch(0.25 0.014 55)` | Ink buttons |
| `--primary-foreground` | `oklch(0.975 0.01 84)` | Paper text on ink |
| `--brand` | `oklch(0.56 0.19 34)` | Ember accent (links, highlights, badges) |
| `--brand-foreground` | `oklch(0.985 0.008 84)` | Text on ember |
| `--moss` | `oklch(0.48 0.075 165)` | Success / earnings / secondary chart |
| `--gold` | `oklch(0.78 0.14 80)` | Star ratings |
| `--destructive` | `oklch(0.53 0.2 27)` | Errors, rejection |
| `--border` | `oklch(0.885 0.018 80)` | Warm thin borders |
| `--ring` | `oklch(0.56 0.19 34)` | Focus ring (ember) |
| `--radius` | `0.75rem` | Base radius; cards `1rem` (`rounded-2xl`) |

Charts: ember, moss, gold, ink blue (`oklch(0.45 0.08 250)`), dusty rose (`oklch(0.62 0.1 10)`).

Dark mode tokens are provided for completeness (warm charcoal surfaces, ember accent), but the product ships light-first.

### Typography

- Display / headings: **Fraunces** (Google Fonts, variable) — `--font-display`. Used for `h1`, `h2`, hero, page titles, pricing.
- Body / UI: **Geist** — `--font-sans`, loaded with `next/font`.
- Heading scale: hero `text-4xl sm:text-5xl lg:text-6xl font-semibold tracking-tight leading-[1.05]`; section `text-3xl md:text-4xl font-semibold tracking-tight`; page title `text-3xl font-semibold`; card title `text-lg font-semibold leading-snug` (sans). One heading style system across all public pages; dashboard page titles use `text-2xl font-semibold`.
- Body: `text-base leading-7`, secondary `text-sm text-muted-foreground`.
- Eyebrow labels: `text-xs font-semibold uppercase tracking-[0.18em] text-brand`.

### Spacing & layout

- Max content width `max-w-7xl` (1280px) with `px-4 sm:px-6 lg:px-8`.
- Public section rhythm: `py-16 md:py-24`; grids `gap-6`.
- Dashboard: full-width content with `p-4 md:p-6 lg:p-8`, grid gap 6.
- 8px base spacing; cards padding `p-5` / `p-6`.

### Components (single style system)

- **Buttons**: shared shadcn `Button`; primary = ink pill-ish (`rounded-xl`), paper text, hover shifts to ember; outline = paper with warm border; ghost = text; sizes sm/default/lg. All buttons use `rounded-xl` (not fully pill) with `cursor-pointer`.
- **Cards**: `rounded-2xl border border-border bg-card` with soft warm shadow on hover (`hover:-translate-y-0.5 hover:shadow-[0_14px_40px_-18px_rgba(40,30,20,0.35)]`), transition 200ms. No hard-coded gradients on cards.
- **Product card**: fixed structure so every card in a row is equal height: thumbnail area `aspect-[16/10]` with `object-cover`, category eyebrow, 2-line clamped title, seller line, star rating, price row (discount price bold + original struck-through), full-width "View details" button at bottom (`mt-auto`).
- **Badges**: status pills with soft tinted backgrounds; `rounded-full text-xs font-medium px-2.5 py-0.5`.
- **Inputs**: `rounded-xl border-border bg-card`, ember focus ring.
- **Tables**: wrapped in card with overflow-x-auto, sticky header on desktop, warm row hover, `/dashboard` mobile card list or horizontal scroll.
- **Navbar**: sticky paper/85 backdrop blur, bottom border, height 64px (`h-16`). Left: logo mark (rounded ink square with ember spark + "PixelMart" in Fraunces semibold). Center: Home, Explore, Become a Seller. Right: auth-dependent (Login/Register or Dashboard/avatar menu + Logout). Mobile: sheet menu. Active link underlined with ember.
- **Footer**: ink-dark (`bg-primary text-primary-foreground`) with paper text; 4 columns (brand+description, marketplace links, legal links, contact+socials), bottom bar with copyright. Social icons include the **X logo** (custom inline SVG path), not the old Twitter bird.
- **Dashboard shell**: sidebar 260px on desktop, ink background, paper text, ember active indicator, brand at top, role badge, nav groups; top bar with mobile sheet trigger, page title, user chip with avatar and dropdown (Profile, Logout). Content on paper.
- **Hero**: two-column on desktop. Left: eyebrow, serif display headline, supporting paragraph, reusable search bar (input + Ember button), quick tag suggestions, CTA buttons ("Explore products", "Start selling"). Right: bento preview mosaic of six digital asset type tiles (template, UI kit, code, illustration, e-book, deck) built with CSS/inline visuals — not a generic stock banner.
- **Section headers**: eyebrow + serif heading + optional description on the left, "View all" link on the right.

### Iconography & imagery

- Icons: Lucide (`lucide-react`), 1.5–2px stroke.
- Brand mark: inline SVG — rounded ink square with an ember 4-point spark and a paper "P".
- No stock photos for product thumbnails in seed data are required by code; seed script may use remote placeholder image URLs or generated SVG data, and admin/seller uploads supply real thumbnails. UI has graceful fallback for missing images.
- Star ratings use the gold token with filled/half/empty states and accessible labels.

### Motion

- Library: `motion` (Motion for React).
- Use a shared `Reveal` client component: fade + 16px rise over 0.5s with `easeOut`, `whileInView` once, `viewport={{ once: true, margin: "-80px" }}`.
- Card hover: translateY(-2px) + shadow, 200ms CSS transitions. Button active: scale 0.98.
- Numbers/charts animate subtly on mount. No parallax, no long delays, no looping attention-seekers.
- `prefers-reduced-motion` respected globally via CSS (`@media (prefers-reduced-motion: reduce)`) and Motion's `useReducedMotion` in components.

### Responsiveness

- Breakpoints: mobile < 640, tablet 640–1024, desktop > 1024.
- Product grids: 1 col mobile (or 2 small cards at ≥ 420px), 2 cols `sm`, 3 cols `lg`, 4 cols on Explore `xl`; equal heights.
- Hero stacks on mobile with search full-width; bento tiles 2 cols.
- Navbar collapses to hamburger below `md`. Dashboard sidebar becomes a sheet below `lg`.
- Tables scroll horizontally inside cards; action buttons remain reachable.

### Accessibility

- Body text contrast ≥ 4.5:1 on paper and card surfaces; muted text only for secondary information.
- Ember accent is not used for long body text on paper; ember buttons use paper text at 14px semibold and pass AA.
- Visible focus rings (`ring-2 ring-ring ring-offset-2`).
- Semantic landmarks (`header`, `nav`, `main`, `footer`), labels on all form fields, `aria-label` on icon-only buttons.
- Keyboard-operable dialogs/sheets from Radix.

## 3. Page blueprints

- **Home**: Navbar → Hero with search + asset mosaic → AI Finder card → Featured Products (6) → Trending → Featured Creators → Why PixelMart (4 features) → Customer Reviews (4) → Recently Added → How It Works (3 steps) → Become a Seller CTA → Footer.
- **Explore**: page header with editable search → filter bar (category, price min/max, rating, file type) + sort select → results count → product grid → pagination.
- **Product Details**: breadcrumb → two columns (gallery left, purchase card right with price, rating, seller link, Buy Now / Add to Cart) → description tabs/sections → details sidebar (file type, size, updated, tags) → reviews list + review form for eligible buyers.
- **Auth**: centered card on paper background with small brand lockup, form fields, ember submit, Google button, cross-links; redirect param preserved.
- **Dashboards**: sidebar + top bar + page title + stat cards row + charts row + tables/lists. Stat cards: label, big serif number, small trend/sub-label, icon in tinted square.

## 4. Chosen design checklist

- [x] One heading, button, card style.
- [x] Equal card sizes and 16:10 image ratio.
- [x] X logo used for social link.
- [x] Motion animations subtle and reduced-motion aware.
- [x] Distinct from reference site and generic course projects.
- [x] Responsive mobile/tablet/desktop.
