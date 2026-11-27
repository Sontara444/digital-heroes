# Digital Heroes — Custom Web-to-Print Platform (Level 2 PRD)

A subscription-free, transactional web-to-print platform serving **six print divisions** under one roof:
1. **Labels & Stickers**
2. **Race & Event Numbers**
3. **MTB Boards**
4. **Stamps**
5. **Trophies**
6. **Laser-Cut Work**

---

## Core Architecture & Stack
- **Frontend:** Next.js 16 (App Router, React 19, TypeScript), Tailwind CSS v4 (`@tailwindcss/postcss`)
- **Backend & Database:** Next.js Node.js Route Handlers + Supabase (PostgreSQL, Auth, RLS, Private Cloud Storage)
- **Server Print Engine:** `sharp` (high-resolution 300/600 DPI PNG rasterization with bleed) + `pdf-lib` (press-sized PDF output) + `papaparse` (CSV variable-data merge) + `jszip` (production bundle export)
- **Payments & Accounting:** Stripe Checkout (`mode: "payment"`) with webhook verification + sandbox evaluation fallback when `STRIPE_SECRET_KEY` is unset; Xero-ready invoice shape & CSV export

---

## Key Features Implemented
- **Role-Based Access Control:** Strict separation between Public Visitors, Registered Customers (`/dashboard`), and Administrators (`/admin`) enforced via `proxy.ts`, server guards (`lib/auth/session.ts`), and Supabase RLS.
- **Parameter-Driven Catalogue:** Dynamic width/height bounds, orientations, materials, and bleed/DPI schemas without SKU duplication.
- **Instant Live Pricing Engine:** Real-time per-unit pricing, automatic volume discounts from 100+ units, and VAT-inclusive totals verified server-side.
- **Web-to-Print Designer:** Locked to defined printable zones (`clampElementToPrintArea`), live per-placeholder shrink-to-fit & tracking (`fitTextToBox`), finished artwork uploads (`PDF`, `SVG`, `AI`, `PNG`), and CSV variable-data row previewer.
- **Proof & Version Control:** Versioned proofs (`v1`, `v2`…), revision change requests, immutable `proof_approval_logs`, and strict **Approval Gate** locking checkout and print files until approved.
- **Server-Side Print & CSV Merge Engine:** Generates high-res PDF + PNG outputs (and per-row merged files for CSV jobs) inside `OrderID_ProductType_Date_Output/`.
- **Customer & Production Dashboards:** Full 6-module customer portal with one-click reorder + downloadable receipts, and full 6-stage (`QUOTE` → `COMPLETED`) admin production console with analytics, archive, and ZIP downloads.

---

## Ambiguity Decisions (PRD §11)
1. **VAT Rate:** Standardized at `20%` (`0.2000`) per `pricing_rules`, shown inclusively in pricing summaries with ex-VAT & tax itemized on checkout and invoices.
2. **Volume Discount Floor:** Automatic discounts unlock at `100+` units (`12%`), `250+` (`20%`), and `500+` (`28%`).
3. **Payment Fallback Mode:** Integrated Stripe Checkout runs whenever `STRIPE_SECRET_KEY` (`sk_...`) is configured; otherwise checkout runs in explicit `sandbox_test` mode so end-to-end order capture and server print generation remain testable immediately.
4. **Email Delivery:** Uses Resend REST API when `RESEND_API_KEY` is configured and logs notifications safely in `notification_logs` / server logs in local development.

---

## Setup & Database Migrations

1. Copy `.env.example` to `.env.local` and configure keys from a **new Supabase project** (PRD §15):
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`
   - `SUPABASE_SECRET_KEY`
2. Run the SQL migrations and seeds in order inside Supabase **SQL Editor**:
   - `supabase/migrations/0001_part1_foundation_catalogue.sql`
   - `supabase/seed/0001_part1_seed.sql`
   - `supabase/migrations/0002_part2_config_pricing.sql`
   - `supabase/seed/0002_part2_seed.sql`
   - `supabase/migrations/0003_part3_designer_proofs.sql`
   - `supabase/migrations/0004_part4_checkout_orders_print.sql`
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

## Deployment (PRD §15)
- Deploy to a **new Vercel account** (never personal/existing).
- Connect to your **new Supabase project** (never personal/existing).
- Add all environment variables from `.env.example` in Vercel Project Settings (never commit `.env.local`).
