-- ============================================================================
-- Digital Heroes — Part 2: Product Configuration & Pricing
-- Migration: 0002_part2_config_pricing.sql
--
-- Covers:
--   - PRD §04: Dynamic materials, extensible template groups, printable zones,
--              and per-placeholder fitting rules (shrink-to-fit, tracking, min/max font)
--   - PRD §05: Live pricing rules, volume discount tiers (e.g. 100+ floor), VAT
--   - PRD §11: QUOTE entry state in product_configurations
-- ============================================================================

-- 1. Product Materials / Substrates
create table if not exists public.product_materials (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products(id) on delete cascade,
  name text not null,
  code text not null,
  finish text not null,
  cost_multiplier numeric(6,3) not null default 1.000 check (cost_multiplier > 0),
  thickness_label text not null default '',
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  unique(product_id, code)
);

create index if not exists idx_product_materials_product on public.product_materials(product_id);

-- 2. Template Groups (PRD §14: extensible without rework)
create table if not exists public.template_groups (
  id uuid primary key default gen_random_uuid(),
  division_id uuid not null references public.divisions(id) on delete cascade,
  name text not null,
  slug text not null unique,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

-- 3. Product Templates (printable zones, bleed, DPI, placeholder fitting rules)
create table if not exists public.product_templates (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products(id) on delete cascade,
  template_group_id uuid not null references public.template_groups(id) on delete cascade,
  name text not null,
  slug text not null unique,
  orientation text not null check (orientation in ('portrait', 'landscape', 'square')),
  trim_width_mm numeric(8,2) not null,
  trim_height_mm numeric(8,2) not null,
  bleed_mm numeric(6,2) not null default 3.0,
  dpi integer not null default 300,
  print_area_bounds jsonb not null,
  placeholders jsonb not null default '[]'::jsonb,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

create index if not exists idx_product_templates_product on public.product_templates(product_id);

-- 4. Pricing Rules (per product: setup fee, per-sq-cm rate, minimum unit price, VAT rate)
create table if not exists public.pricing_rules (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null unique references public.products(id) on delete cascade,
  base_setup_fee numeric(10,2) not null default 0,
  rate_per_sq_cm numeric(10,4) not null,
  min_unit_price numeric(10,2) not null default 0.15,
  vat_rate numeric(5,4) not null default 0.2000,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

drop trigger if exists trg_pricing_rules_updated_at on public.pricing_rules;
create trigger trg_pricing_rules_updated_at
  before update on public.pricing_rules
  for each row execute function public.set_updated_at();

-- 5. Volume Discount Tiers (PRD §05: automatic discounts from quantity floor e.g. 100 units)
create table if not exists public.volume_discount_tiers (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products(id) on delete cascade,
  min_quantity integer not null check (min_quantity > 0),
  discount_percent numeric(5,2) not null check (discount_percent > 0 and discount_percent < 100),
  created_at timestamptz not null default now(),
  unique(product_id, min_quantity)
);

create index if not exists idx_volume_tiers_product on public.volume_discount_tiers(product_id, min_quantity);

-- 6. Saved Quotes / Product Configurations (PRD §05, §11 QUOTE pipeline stage)
create table if not exists public.product_configurations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete set null,
  organization_id uuid references public.organizations(id) on delete set null,
  product_id uuid not null references public.products(id) on delete restrict,
  material_id uuid references public.product_materials(id) on delete set null,
  template_id uuid references public.product_templates(id) on delete set null,
  width_mm numeric(8,2) not null,
  height_mm numeric(8,2) not null,
  orientation text not null check (orientation in ('portrait', 'landscape', 'square')),
  quantity integer not null check (quantity > 0),
  unit_price_ex_vat numeric(10,2) not null,
  discount_percent numeric(5,2) not null default 0,
  subtotal_ex_vat numeric(10,2) not null,
  vat_amount numeric(10,2) not null,
  total_inc_vat numeric(10,2) not null,
  status text not null default 'quote' check (status in ('draft', 'quote', 'converted')),
  created_at timestamptz not null default now()
);

create index if not exists idx_product_configs_user on public.product_configurations(user_id);

-- ============================================================================
-- RLS Policies
-- ============================================================================
alter table public.product_materials enable row level security;
alter table public.template_groups enable row level security;
alter table public.product_templates enable row level security;
alter table public.pricing_rules enable row level security;
alter table public.volume_discount_tiers enable row level security;
alter table public.product_configurations enable row level security;

drop policy if exists "materials_public_read" on public.product_materials;
create policy "materials_public_read" on public.product_materials
  for select using (is_active = true or public.is_admin());
drop policy if exists "materials_admin_write" on public.product_materials;
create policy "materials_admin_write" on public.product_materials
  for all using (public.is_admin()) with check (public.is_admin());

drop policy if exists "template_groups_public_read" on public.template_groups;
create policy "template_groups_public_read" on public.template_groups
  for select using (is_active = true or public.is_admin());
drop policy if exists "template_groups_admin_write" on public.template_groups;
create policy "template_groups_admin_write" on public.template_groups
  for all using (public.is_admin()) with check (public.is_admin());

drop policy if exists "templates_public_read" on public.product_templates;
create policy "templates_public_read" on public.product_templates
  for select using (is_active = true or public.is_admin());
drop policy if exists "templates_admin_write" on public.product_templates;
create policy "templates_admin_write" on public.product_templates
  for all using (public.is_admin()) with check (public.is_admin());

drop policy if exists "pricing_rules_public_read" on public.pricing_rules;
create policy "pricing_rules_public_read" on public.pricing_rules
  for select using (true);
drop policy if exists "pricing_rules_admin_write" on public.pricing_rules;
create policy "pricing_rules_admin_write" on public.pricing_rules
  for all using (public.is_admin()) with check (public.is_admin());

drop policy if exists "volume_tiers_public_read" on public.volume_discount_tiers;
create policy "volume_tiers_public_read" on public.volume_discount_tiers
  for select using (true);
drop policy if exists "volume_tiers_admin_write" on public.volume_discount_tiers;
create policy "volume_tiers_admin_write" on public.volume_discount_tiers
  for all using (public.is_admin()) with check (public.is_admin());

drop policy if exists "configs_owner_or_admin_select" on public.product_configurations;
create policy "configs_owner_or_admin_select" on public.product_configurations
  for select using (user_id = auth.uid() or public.is_admin());
drop policy if exists "configs_owner_insert" on public.product_configurations;
create policy "configs_owner_insert" on public.product_configurations
  for insert with check (user_id = auth.uid() or public.is_admin());
drop policy if exists "configs_owner_or_admin_update" on public.product_configurations;
create policy "configs_owner_or_admin_update" on public.product_configurations
  for update using (user_id = auth.uid() or public.is_admin());
