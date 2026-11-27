# Digital Heroes — Database Schema Documentation

This document tracks the PostgreSQL schema managed in Supabase (PRD §15).

---

## Part 1: Foundation & Product Catalogue (`0001_part1_foundation_catalogue.sql`)

### Role & Access Model (PRD §03, §10, §11)
| Role | Authentication | Scope & Permissions |
| --- | --- | --- |
| **Public Visitor** | Unauthenticated (`anon`) | Read active `divisions`, active `products`, and published `gallery_items`. |
| **Registered Customer** | Authenticated (`customer`) | Visitor permissions + read/update own `profiles` row (cannot self-escalate `role`) and read own `organizations` row. |
| **Administrator** | Authenticated (`admin`) | Full read/write across `organizations`, `profiles`, `divisions`, `products`, and `gallery_items`. |

---

### Tables

#### 1. `public.organizations`
Supports future corporate / multi-account ordering (PRD §14).
- `id` (`uuid`, PK)
- `name` (`text`, not null)
- `slug` (`text`, unique, not null)
- `billing_email` (`text`, nullable)
- `vat_number` (`text`, nullable)
- `created_at`, `updated_at` (`timestamptz`)

#### 2. `public.profiles`
Linked 1:1 with `auth.users` (`on delete cascade`). Auto-created on signup via `on_auth_user_created` trigger with default `role = 'customer'`.
- `id` (`uuid`, PK, FK → `auth.users.id`)
- `email` (`text`, not null)
- `full_name` (`text`, nullable)
- `phone` (`text`, nullable)
- `role` (`text`, `'customer' | 'admin'`, default `'customer'`)
- `organization_id` (`uuid`, nullable FK → `organizations.id`)
- `account_status` (`text`, `'active' | 'suspended' | 'pending'`, default `'active'`)
- `created_at`, `updated_at` (`timestamptz`)

Security guards:
- `public.is_admin()` (`SECURITY DEFINER`) prevents recursive RLS lookups.
- `trg_profiles_prevent_escalation` blocks non-admin updates to `role`, `account_status`, or `organization_id`.

#### 3. `public.divisions`
Data-driven print divisions (PRD §04, §14 — new divisions can be added without code rework).
Initial 6 divisions:
1. Labels & Stickers (`labels-stickers`)
2. Race & Event Numbers (`race-event-numbers`)
3. MTB Boards (`mtb-boards`)
4. Stamps (`stamps`)
5. Trophies (`trophies`)
6. Laser-Cut Work (`laser-cut-work`)

Columns: `id`, `name`, `slug` (unique), `tagline`, `description`, `sort_order`, `is_active`, `created_at`, `updated_at`.

#### 4. `public.products`
Parameter-driven products (PRD §04 — dynamic sizing without SKU bloat).
- `id` (`uuid`, PK)
- `division_id` (`uuid`, FK → `divisions.id`)
- `name` (`text`, not null)
- `slug` (`text`, unique, not null)
- `summary` (`text`, not null)
- `parameter_schema` (`jsonb`, not null) — stores `minWidthMm`, `maxWidthMm`, `minHeightMm`, `maxHeightMm`, `defaultWidthMm`, `defaultHeightMm`, `allowedOrientations`, `minQuantity`, `supportsCsvVariableData`, `defaultBleedMm`, `targetDpi`.
- `is_active` (`boolean`, default `true`)
- `created_at`, `updated_at` (`timestamptz`)

#### 5. `public.gallery_items`
Live work showcase organized by product division (PRD §12).
- `id` (`uuid`, PK)
- `division_id` (`uuid`, FK → `divisions.id`)
- `product_id` (`uuid`, nullable FK → `products.id`)
- `title` (`text`, not null)
- `specs_summary` (`text`, not null)
- `image_url` (`text`, not null)
- `sort_order` (`integer`, default `0`)
- `is_published` (`boolean`, default `true`)
- `created_at`, `updated_at` (`timestamptz`)
