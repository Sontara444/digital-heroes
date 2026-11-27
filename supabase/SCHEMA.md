# Digital Heroes — Database Schema Documentation

This document tracks the full PostgreSQL schema managed in Supabase (PRD §15).

---

## Role & Access Model (PRD §03, §10, §11)
| Role | Authentication | Scope & Permissions |
| --- | --- | --- |
| **Public Visitor** | Unauthenticated (`anon`) | Read active `divisions`, `products`, `gallery_items`, `product_materials`, `template_groups`, `product_templates`, `pricing_rules`, `volume_discount_tiers`. |
| **Registered Customer** | Authenticated (`customer`) | Visitor permissions + own `profiles`, `product_configurations`, `design_assets`, `saved_designs`, `proofs`, `proof_approval_logs`, `orders`, `order_items`, `payments`, `invoices`. **Zero access** to `print_jobs`, `print_files`, or `print-outputs` bucket. |
| **Administrator** | Authenticated (`admin`) | Full access across all tables, production pipeline advancement, analytics, user/product management, and production file downloads. |

---

## Migration Overview

1. `0001_part1_foundation_catalogue.sql`
   - `organizations`: Corporate / multi-account ordering extensibility (PRD §14).
   - `profiles`: 1:1 with `auth.users` via auto-signup trigger (`role`: `customer` | `admin`, `account_status`). Includes `prevent_profile_privilege_escalation()` trigger.
   - `divisions`: The 6 print divisions (*Labels & Stickers, Race & Event Numbers, MTB Boards, Stamps, Trophies, Laser-Cut Work*).
   - `products`: Parameter-driven product catalog with `parameter_schema` JSONB (no per-size SKU bloat).
   - `gallery_items`: Real print examples organized by division.

2. `0002_part2_config_pricing.sql`
   - `product_materials`: Material substrates, finishes, and cost multipliers.
   - `template_groups` & `product_templates`: Printable bounds, bleed (mm), DPI, and per-placeholder fitting rules (`shrinkToFit`, `minFontSizePt`, `maxFontSizePt`, `minTrackingEm`, `maxTrackingEm`).
   - `pricing_rules`: Base setup fee, rate per sq cm, minimum unit price, and VAT rate.
   - `volume_discount_tiers`: Automatic quantity-floor discounts (e.g., 100+ units = 12%, 250+ = 20%, 500+ = 28%).
   - `product_configurations`: Saved visitor/customer quote snapshots (`QUOTE` entry point).

3. `0003_part3_designer_proofs.sql`
   - `design_assets`: Uploaded logos, finished artwork (`PDF`/`SVG`/`AI`/`PNG`), and CSV datasets.
   - `saved_designs`: Stored artwork JSON + configuration snapshot + `design_score_meta` + SVG thumbnail.
   - `proofs`: Versioned proof records (`v1`, `v2`, ...) with `pending_review` / `changes_requested` / `approved` approval gate.
   - `proof_approval_logs`: Immutable audit trail recording who approved or requested changes on which version and when.
   - Private storage buckets: `design-uploads`, `csv-datasets`.

4. `0004_part4_checkout_orders_print.sql`
   - `orders`: Per-order transactional records (`QUOTE` -> `ORDER` -> `ARTWORK` -> `PROOF` -> `PRODUCTION` -> `COMPLETED`), `files_unlocked` gate flag, `xero_export_payload`, and `is_archived`.
   - `order_items`: Line items linking product, saved design, and approved proof.
   - `payments`: Transactional Stripe / sandbox payment records (never recurring subscriptions).
   - `invoices`: Xero-ready accounting structure (`ACCREC`, `AccountCode`, `TaxType`) + downloadable receipts.
   - `print_jobs` & `print_files`: Admin-only server print outputs grouped under `OrderID_ProductType_Date_Output` in the private `print-outputs` storage bucket.
   - `order_status_history` & `notification_logs`: Pipeline audit and email notification tracking.
