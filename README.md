<p align="center">
  <img src="public/logo.svg" alt="Digital Heroes" width="252" height="48" />
</p>

# Digital Heroes — Custom Web-to-Print Platform (Level 2 PRD)

A subscription-free, transactional web-to-print platform. Customers configure, design, proof and pay for custom print online, and the server generates press-ready files.

![Next.js 16](https://img.shields.io/badge/Next.js-16-black) ![React 19](https://img.shields.io/badge/React-19-149eca) ![Supabase](https://img.shields.io/badge/Supabase-Postgres%20%2B%20Auth-3ecf8e) ![Stripe](https://img.shields.io/badge/Stripe-Checkout-635bff) ![Tests](https://img.shields.io/badge/tests-vitest-6e9f18)

It serves **six print divisions** under one roof:

| # | Division |
|---|---|
| 1 | **Labels & Stickers** |
| 2 | **Race & Event Numbers** |
| 3 | **MTB Boards** |
| 4 | **Stamps** |
| 5 | **Trophies** |
| 6 | **Laser-Cut Work** |

## Contents

- [Core Architecture & Stack](#core-architecture--stack)
- [Key Features Implemented](#key-features-implemented)
- [How to Use](#how-to-use)
- [Order Lifecycle](#order-lifecycle)
- [Security & Rate Limiting](#security--rate-limiting)
- [Performance & Caching](#performance--caching)
- [Ambiguity Decisions (PRD §11)](#ambiguity-decisions-prd-11)
- [Setup & Database Migrations](#setup--database-migrations)
- [Local Development & Verification](#local-development--verification)
- [Testing](#testing)
- [Deployment (PRD §15)](#deployment-prd-15)
- [Brand Assets](#brand-assets)
- [Gallery Image Credits](#gallery-image-credits)

---

## Core Architecture & Stack

```mermaid
flowchart LR
  subgraph Browser
    UI["Storefront · Designer · Dashboards"]
  end
  subgraph Next["Next.js 16 (App Router)"]
    Proxy["proxy.ts<br/>session refresh + route guard"]
    RSC["Server Components"]
    API["Route Handlers<br/>rate limited"]
    Engine["Print Engine<br/>sharp · pdf-lib · papaparse · jszip"]
  end
  subgraph Supabase
    DB[("Postgres + RLS")]
    Auth["Auth"]
    Store[("Private Storage")]
  end
  Stripe["Stripe Checkout + Webhooks"]
  Resend["Resend Email"]

  UI --> Proxy --> RSC
  UI --> API
  RSC --> DB
  API --> DB
  API --> Store
  API --> Engine --> Store
  Proxy -. "JWT verify" .-> Auth
  API --> Stripe
  Stripe -- webhook --> API
  API --> Resend
```

| Layer | Technology |
|---|---|
| **Frontend** | Next.js 16 (App Router, React 19, TypeScript), Tailwind CSS v4 (`@tailwindcss/postcss`) |
| **Backend & Database** | Next.js Node.js Route Handlers + Supabase (PostgreSQL, Auth, RLS, Private Cloud Storage) |
| **Server Print Engine** | `sharp` (high-resolution 300/600 DPI PNG rasterization with bleed) + `pdf-lib` (press-sized PDF output) + `papaparse` (CSV variable-data merge) + `jszip` (production bundle export) |
| **Payments & Accounting** | Stripe Checkout (`mode: "payment"`) with webhook verification + sandbox evaluation fallback when `STRIPE_SECRET_KEY` is unset; Xero-ready invoice shape & CSV export |

---

## Key Features Implemented

| Feature | What it does |
|---|---|
| **Role-Based Access Control** | Strict separation between Public Visitors, Registered Customers (`/dashboard`), and Administrators (`/admin`) enforced via `proxy.ts`, server guards (`lib/auth/session.ts`), and Supabase RLS. Suspended accounts are rejected by every customer API. |
| **Parameter-Driven Catalogue** | Dynamic width/height bounds, orientations, materials, and bleed/DPI schemas without SKU duplication. |
| **Instant Live Pricing Engine** | Real-time per-unit pricing, automatic volume discounts from 100+ units, and VAT-inclusive totals verified server-side. |
| **Web-to-Print Designer** | Locked to defined printable zones (`clampElementToPrintArea`), live per-placeholder shrink-to-fit & tracking (`fitTextToBox`), finished artwork uploads (`PDF`, `SVG`, `AI`, `PNG`), and CSV variable-data row previewer. |
| **Proof & Version Control** | Versioned proofs (`v1`, `v2`…), revision change requests, immutable `proof_approval_logs`, and strict **Approval Gate** locking checkout and print files until approved. |
| **Server-Side Print & CSV Merge Engine** | Generates high-res PDF + PNG outputs (and per-row merged files for CSV jobs) inside `OrderID_ProductType_Date_Output/`. |
| **Customer & Production Dashboards** | Full 6-module customer portal with one-click reorder + downloadable receipts, and full 6-stage (`QUOTE` → `COMPLETED`) admin production console with analytics, archive, and ZIP downloads. |
| **Live Work Gallery** | Photographic examples for all six divisions, filterable by product family (`/gallery`), served as optimised 1200×750 WebP from `public/gallery/`. |
| **Hardened Write Paths** | One shared order service (`lib/services/checkout.ts`) for checkout and reorder, customer read-only RLS on proofs/orders, HTML-escaped user content in transactional emails, and RFC 4180-quoted Xero CSV export. |

---

## How to Use

### Customer journey

```mermaid
flowchart TD
  Start(["Visit the storefront /"]) --> Browse["Browse a division or /gallery"]
  Browse --> Configure["/configure<br/>pick product, size, material, quantity"]
  Configure --> Price["Live price updates<br/>volume discount from 100 units, VAT shown"]
  Price --> Mode{"How will you supply artwork?"}
  Mode -- "Design online" --> Designer["/designer<br/>edit text and logos inside the print zone"]
  Mode -- "Upload finished file" --> Upload["Upload PDF / SVG / AI / PNG"]
  Mode -- "Variable data" --> CSV["Upload CSV and map columns<br/>to placeholders, preview rows"]
  Designer --> Save["Save design<br/>(sign in or sign up)"]
  Upload --> Save
  CSV --> Save
  Save --> Proof["Generate proof v1"]
  Proof --> Review{"Review proof in<br/>/dashboard/proofs"}
  Review -- "Request changes" --> Revise["Edit design, new proof v2, v3..."]
  Revise --> Review
  Review -- "Approve" --> Checkout["/checkout<br/>shipping address + payment"]
  Checkout --> Pay{"Stripe configured?"}
  Pay -- yes --> Stripe["Stripe Checkout"]
  Pay -- no --> Sandbox["sandbox_test mode"]
  Stripe --> Paid["Order paid"]
  Sandbox --> Paid
  Paid --> Track["Track progress in /dashboard/orders<br/>download VAT receipt"]
  Track --> Reorder["One-click reorder<br/>re-priced at current rates"]
  Reorder --> Checkout
```

| Step | Where | Notes |
|---|---|---|
| Configure & price | `/configure` | Size must be within the product's min/max; quantity must meet its minimum |
| Design | `/designer` | Elements are clamped to the print area; long text shrinks to fit |
| Save & proof | `/dashboard/designs`, `/dashboard/proofs` | Every proof is a versioned, immutable snapshot |
| Approve | `/dashboard/proofs` | Checkout stays locked until a proof is approved |
| Pay | `/checkout` | Stripe Checkout, or `sandbox_test` when `STRIPE_SECRET_KEY` is unset |
| Track & reorder | `/dashboard/orders` | Receipts, order stage, one-click reorder |
| Account | `/dashboard/account` | Profile details |

### Admin production flow

```mermaid
flowchart TD
  Login(["Sign in as admin"]) --> Console["/admin<br/>analytics + open jobs"]
  Console --> Orders["/admin/orders"]
  Orders --> Job["Open a paid job"]
  Job --> Files["Download print bundle (ZIP)<br/>OrderID_ProductType_Date_Output/"]
  Files --> Stage["Set stage<br/>e.g. PRODUCTION → COMPLETED"]
  Stage --> Notify["Customer is emailed on status changes"]
  Console --> Products["/admin/products<br/>edit setup fee and rate per cm²"]
  Products --> Live["Storefront prices refresh immediately"]
  Console --> Users["/admin/users<br/>manage roles and account status"]
  Console --> Xero["Export invoices to Xero (CSV)"]
```

### What happens behind "Pay"

```mermaid
sequenceDiagram
  actor C as Customer
  participant App as Next.js API
  participant S as Stripe
  participant DB as Supabase
  participant PE as Print Engine
  C->>App: POST /api/checkout
  App->>App: re-price from live data
  App->>DB: create order (stage ORDER, unpaid)
  App->>S: create Checkout Session
  App-->>C: redirect to Stripe
  C->>S: pay
  S->>App: webhook checkout.session.completed
  App->>App: verify signature, de-duplicate event
  App->>DB: mark paid
  App->>DB: stage ORDER → PRODUCTION
  App->>PE: generate PDF + PNG (per CSV row)
  PE->>DB: store print files
  App-->>C: confirmation email
```

---

## Order Lifecycle

```mermaid
stateDiagram-v2
  direction LR
  [*] --> QUOTE
  QUOTE --> ORDER: Stripe checkout started
  QUOTE --> PRODUCTION: sandbox_test checkout
  ORDER --> QUOTE: payment failed / session expired
  ORDER --> PRODUCTION: payment confirmed (webhook)
  ARTWORK --> PROOF: admin
  PROOF --> PRODUCTION: admin
  PRODUCTION --> COMPLETED: admin
  COMPLETED --> [*]
```

> [!IMPORTANT]
> Checkout is locked until a proof is approved, so nothing reaches `PRODUCTION` without one. `ARTWORK` and `PROOF` are stages admins can set manually from the production console. Print files are generated from the approved proof's snapshot, never from the live design (see decision 6 below). A paid order is never downgraded by a late Stripe `expired` event.

---

## Security & Rate Limiting

```mermaid
flowchart LR
  Req["Incoming API request"] --> RL{"Rate limit<br/>(IP + route bucket)"}
  RL -- over limit --> R429["429 + Retry-After"]
  RL -- ok --> Size{"Body size check"}
  Size -- too large --> R413["413"]
  Size -- ok --> Auth{"getAuthorizedApiSession<br/>role + active account"}
  Auth -- denied --> R401["401 / 403"]
  Auth -- ok --> Zod{"zod validation<br/>+ storage path ownership"}
  Zod -- invalid --> R400["400 / 403"]
  Zod -- ok --> Handler["Route handler"]
```

**Rate limits** are defined in one place, `RATE_LIMITS` in [`lib/security/rate-limit.ts`](lib/security/rate-limit.ts). Each limit applies per client IP and per server instance, and each limited handler checks it first.

| Route | Limit |
|---|---|
| `POST /api/auth/login` | 10 / 5 min |
| `POST /api/auth/signup` | 5 / hour |
| `/api/checkout`, `/api/orders/[orderId]/reorder` | 10 / min |
| `/api/quotes`, `/api/assets/upload`, `/api/proofs`, `/api/proofs/[id]/action` | 20 / min |
| `POST /api/designs` | 30 / min |
| `GET /api/designs` | 60 / min |
| `/api/pricing/calculate`, `/api/catalogue` | 120 / min |
| `/api/webhooks/stripe`, `/api/health`, admin routes | Not limited (Stripe retries webhooks) |

Blocked requests get `429` with `Retry-After` and `X-RateLimit-Limit / Remaining / Reset` headers.

> [!WARNING]
> The default store is **in-memory**, so each server instance (and each serverless instance on Vercel) keeps its own limits. For a hard global limit across instances, plug a Redis/Upstash store into `setRateLimitStore()`; the `RateLimitStore` interface supports async stores. Client IPs come from `x-forwarded-for`, which is only trustworthy behind a proxy that overwrites it (Vercel does).

**Other hardening:**

| Control | Where |
|---|---|
| `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `X-Frame-Options: DENY`, `Permissions-Policy` (camera/mic/geolocation off), `X-Powered-By` removed | `next.config.ts` |
| Content-Security-Policy: same-origin scripts/styles/fonts, `img-src 'self' data: blob:`, Supabase-only `connect-src`, `object-src 'none'`, `base-uri`/`form-action 'self'`, `frame-ancestors 'none'` | `next.config.ts` |
| HSTS (2 years, `includeSubDomains`) | `next.config.ts`, production only |
| Upload bodies capped at 25 MB (`413` before parsing); design saves capped at 5 MB | `lib/security/request-guards.ts` |
| Upload MIME type derived from the validated file extension, not the browser | `app/api/assets/upload` |
| Uploaded SVGs with scripts, event handlers, `foreignObject`, `javascript:` links or entity declarations are rejected | `lib/security/svg-safety.ts` |
| Proof renderer only embeds `data:image/*;base64` logos | `svg-renderer.ts` |
| Hard bounds on dimensions (≤ 5000 mm), quantity (≤ 100,000) and address field lengths before per-product checks | `lib/validation/order-inputs.ts` |
| Supabase auth errors mapped to fixed user-safe messages; unknown errors logged server-side only | `lib/security/auth-errors.ts` |
| Customers may only reference storage paths under their own `<userId>/` folder | `app/api/designs` |
| Suspended accounts rejected by customer APIs | `getAuthorizedApiSession` |
| User text escaped in SVG proofs and email HTML | `svg-renderer.ts`, `email.ts` |

> [!NOTE]
> `script-src` allows `'unsafe-inline'` because Next.js inlines its hydration payload. Moving to per-request nonces (set in `proxy.ts`) would tighten this further. The in-memory rate-limit store is still per instance (see above).

---

## Performance & Caching

```mermaid
sequenceDiagram
  participant B as Browser
  participant P as proxy.ts
  participant S as Server Component
  participant SB as Supabase
  B->>P: navigate /configure
  alt no sb-*-auth-token cookie
    P-->>S: pass through (no network call)
  else signed in
    P->>P: getClaims() verifies JWT locally (JWKS cached)
    P-->>S: refreshed cookies
  end
  S->>S: catalogue from unstable_cache (60s, tag "catalogue")
  S->>SB: profile query (signed-in only)
  S-->>B: HTML / RSC payload (client reuses for 30s)
```

| Optimisation | Effect |
|---|---|
| `proxy.ts` skips Supabase when there is no session cookie, and otherwise verifies with `getClaims()` (local JWT check) | Removes ~1 network round-trip per request, including link prefetches |
| `getCurrentSession` uses `getClaims()` + one profile query | Removes a serial `getUser()` round-trip per render |
| Storefront catalogue & pricing bundles cached with `unstable_cache` (60 s, tag `catalogue`) | `/configure` warm render: ~0.9 s → ~6 ms (measured locally) |
| Admin product edits call `revalidateTag("catalogue")` | Price changes appear immediately |
| Admin/dashboard layouts use narrow loaders and head-only count queries | No longer download full datasets just to render a badge |
| `experimental.staleTimes.dynamic = 30` | Back/forward and repeat navigations reuse the client cache for 30 s |
| Designer only renders the live proof SVG when the proof view is visible | Smoother dragging |

> [!NOTE]
> Checkout, `/api/pricing/calculate` and `/api/quotes` always price from **live** data, so customers are charged correctly even if a cached storefront page is up to 60 s old. With `getClaims()`, a session revoked server-side stays valid until its JWT expires (≤ ~1 h); role changes and suspensions still apply immediately because `profiles` is re-read per request.

> [!TIP]
> `npm run dev` uses `next dev --webpack`, which compiles each route on first visit and runs React's slower dev build, so it is not a fair speed test. Judge real performance with `npm run build && npm start`.

---

## Ambiguity Decisions (PRD §11)
1. **VAT Rate:** Standardized at `20%` (`0.2000`) per `pricing_rules`, shown inclusively in pricing summaries with ex-VAT & tax itemized on checkout and invoices.
2. **Volume Discount Floor:** Automatic discounts unlock at `100+` units (`12%`), `250+` (`20%`), and `500+` (`28%`).
3. **Payment Fallback Mode:** Integrated Stripe Checkout runs whenever `STRIPE_SECRET_KEY` (`sk_...`) is configured; otherwise checkout runs in explicit `sandbox_test` mode so end-to-end order capture and server print generation remain testable immediately.
4. **Email Delivery:** Uses Resend REST API when `RESEND_API_KEY` is configured and logs notifications safely in `notification_logs` / server logs in local development.
5. **"Score / configuration of saved designs" (PRD §10):** Interpreted as a print-readiness score (0–100) stored in `design_score_meta` per saved design (100 when artwork is present; designs with elements outside the print area are rejected at save time), shown alongside the saved configuration (size, material, quantity, DPI, bleed, CSV row count).
6. **Approved = printed (PRD §06, §08):** Every proof version stores an immutable snapshot of the design it was rendered from. Print files are generated from the approved proof's snapshot, so editing a design after approval can never change what is printed — it requires a new proof version.
7. **One-click reorder (PRD §09):** "One click" means no redesign and no re-proofing — not free. A reorder reuses the saved artwork, approved proof, size, material, quantity and shipping address, is **re-priced at current rates**, and goes through the same payment step as a normal checkout.
8. **Write paths are server-only:** Customers have read-only database access to proofs, approval logs, orders and order items. All writes go through authorised route handlers, so the approval gate and payment step cannot be bypassed via the Supabase REST API.
9. **Gallery imagery (PRD §01, §12):** The brief asks for "live examples of real print work", but no client photography was supplied. The gallery therefore uses openly licensed photographs from Wikimedia Commons that represent each division (credited below). They are drop-in replaceable: put the real job photos in `public/gallery/` and update `gallery_items.image_url`.

---

## Setup & Database Migrations

1. Create `.env.local` with keys from a **new Supabase project** (PRD §15):

   | Variable | Required | Purpose |
   | --- | --- | --- |
   | `NEXT_PUBLIC_SUPABASE_URL` | ✅ | Supabase project URL |
   | `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | ✅ | Public (browser) key — RLS applies |
   | `SUPABASE_SECRET_KEY` | ✅ | Server-only service key — never exposed to the browser |
   | `NEXT_PUBLIC_APP_URL` | ✅ | Public site URL, e.g. `http://localhost:3000` |
   | `STRIPE_SECRET_KEY` / `STRIPE_WEBHOOK_SECRET` | Optional | Live Stripe Checkout; when unset, checkout runs in `sandbox_test` mode |
   | `RESEND_API_KEY` / `EMAIL_FROM` | Optional | Transactional email; when unset, emails are logged on the server |

   > [!NOTE]
   > The legacy names `NEXT_PUBLIC_SUPABASE_ANON_KEY` and `SUPABASE_SERVICE_ROLE_KEY` are also accepted as fallbacks.

2. Run the SQL migrations and seeds in order inside Supabase **SQL Editor**:

   ```mermaid
   flowchart LR
     M1["migration 0001<br/>foundation + catalogue"] --> S1["seed 0001"] --> M2["migration 0002<br/>config + pricing"] --> S2["seed 0002"] --> M3["migration 0003<br/>designer + proofs"] --> M4["migration 0004<br/>checkout + orders + print"] --> M5["migration 0005<br/>stripe idempotency"] --> M6["migration 0006<br/>proof snapshots + lockdown"] --> S3["seed 0003<br/>(optional)"]
   ```

   - `supabase/migrations/0001_part1_foundation_catalogue.sql`
   - `supabase/seed/0001_part1_seed.sql`
   - `supabase/migrations/0002_part2_config_pricing.sql`
   - `supabase/seed/0002_part2_seed.sql`
   - `supabase/migrations/0003_part3_designer_proofs.sql`
   - `supabase/migrations/0004_part4_checkout_orders_print.sql`
   - `supabase/migrations/0005_stripe_webhook_idempotency.sql`
   - `supabase/migrations/0006_proof_snapshots_and_write_lockdown.sql`
   - `supabase/seed/0003_gallery_photos.sql` *(only needed for databases seeded before the gallery photos were added; a no-op otherwise)*

3. Create an admin user by signing up via `/signup` and promoting in Supabase SQL Editor:
   ```sql
   update public.profiles set role = 'admin' where email = 'your-admin@example.com';
   ```

---

## Local Development & Verification

```bash
npm install
npm run lint
npm test
npm run build
npm run dev
```

> [!CAUTION]
> Don't run `npm run build` while `npm run dev` is running. The build cleans `.next/`, so the dev server loses its generated route types until it is restarted.

---

## Testing

The test suite uses [Vitest](https://vitest.dev) and runs in Node with no database or network: Supabase, Stripe, the print engine and `fetch` are mocked where needed.

```bash
npm test            # run once
npx vitest          # watch mode
```

| Test file | Covers |
|---|---|
| `tests/core.test.ts` | End-to-end domain flow: pricing, fitting, SVG proof, real PDF/PNG buffers, output folder naming, Xero payload |
| `tests/pricing.test.ts` | Dimension/quantity boundaries, min-price floor, material multiplier, every discount tier, penny rounding, client/server determinism |
| `tests/fitting.test.ts` | Shrink-to-fit, 4 pt floor, word wrap, overflow reporting, print-area clamping and tolerance |
| `tests/svg-renderer.test.ts` | Bleed, XML escaping (SVG injection), rotation, alignment, CSV substitution and fallback, logos, upload mode, guides |
| `tests/stripe-webhook.test.ts` | Signature check, paid/async/failed/expired events, idempotency, no duplicate print jobs or emails |
| `tests/rate-limit.test.ts` | Limits, 429 headers, window reset, per-IP/per-bucket isolation, IP parsing, pruning, request guards |
| `tests/security-hardening.test.ts` | SVG upload scanning, logo data-URL allow-list, input bounds, auth error mapping |
| `tests/env.test.ts` | Env validation, legacy key fallbacks, browser-context guard |
| `tests/email.test.ts` | HTML escaping, dev-log mode, Resend payload, provider and network errors |
| `tests/accounting.test.ts` | Xero invoice mapping and RFC 4180 CSV quoting |
| `tests/format.test.ts` | London-time date formatting and initials |

---

## Deployment (PRD §15)
- Deploy to a **new Vercel account** (never personal/existing).
- Connect to your **new Supabase project** (never personal/existing).
- Add all environment variables from the table above in Vercel Project Settings (never commit `.env.local`).

> [!WARNING]
> Keep the Supabase storage buckets private (the migrations create them private), and swap the in-memory rate-limit store for Redis/Upstash if you need global limits across serverless instances.

---

## Brand Assets

| File | Use |
|---|---|
| `public/logo.svg` | Full logo (mark + wordmark) for docs and marketing |
| `app/icon.svg` | Favicon (adapts to dark mode) |
| `app/apple-icon.png` | 180×180 iOS home-screen icon |
| `components/layout/BrandMark.tsx` | In-app logo (`BrandMark`, plus `BrandGlyph` for the mark alone) |

The mark is a print sheet with a folded corner (the fold doubles as a hero's cape) and a cut-out "h". Brand accent: **`#C84B1F`** (`--color-brand-500` in `app/globals.css`); ink `#18181B`; paper `#FAF9F5`.

---

## Gallery Image Credits

Photographs from [Wikimedia Commons](https://commons.wikimedia.org/), resized and cropped to 1200×750 WebP. Adapted images keep their original licence.

| File | Source | Author | Licence |
| --- | --- | --- | --- |
| `labels-stickers.webp` | [Dot stickers – Small and large – 6 sheets](https://commons.wikimedia.org/wiki/File:Dot_stickers_-_Small_and_large_-_6_sheets.jpg) | nclm | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0) |
| `race-event-numbers.webp` | [Bib race RunUralan Elista](https://commons.wikimedia.org/wiki/File:Bib_race_RunUralan_Elista.jpg) | Erokhin | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0) |
| `mtb-boards.webp` | [Cranky Monkey Mountain Bike Race 150425-M-RU287-063](https://commons.wikimedia.org/wiki/File:Cranky_Monkey_Mountain_Bike_Race_150425-M-RU287-063.jpg) | Pfc. Terry Miller, U.S. Marine Corps | Public domain |
| `stamps.webp` | [Geschäftsstempel Rubber stamps Stempel 01](https://commons.wikimedia.org/wiki/File:Gesch%C3%A4ftsstempel_Rubber_stamps_Stempel_01.jpg) | Iswoar | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0) |
| `trophies.webp` | [Shelf of sports trophies](https://commons.wikimedia.org/wiki/File:Shelf_of_sports_trophies_(panoramio_(1841)).jpg) | Bin Al Stroker | [CC BY 3.0](https://creativecommons.org/licenses/by/3.0) |
| `laser-cut-work.webp` | [Laser cutting snowflakes](https://commons.wikimedia.org/wiki/File:Laser_cutting_snowflakes.jpg) | Andy Dingley | [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0) |
