-- ============================================================================
-- Digital Heroes — Part 1: Foundation & Product Catalogue
-- Migration: 0001_part1_foundation_catalogue.sql
--
-- Covers:
--   - PRD §03: Role-based access control (visitor, customer, admin)
--   - PRD §04: 6 print divisions + parameter-driven products (no SKU bloat)
--   - PRD §12: Live work gallery organized by product division
--   - PRD §14: Extensible divisions & corporate/multi-account organizations
-- ============================================================================

-- 1. Shared updated_at trigger helper
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- 2. Organizations (PRD §14: corporate / multi-account ordering extensibility)
create table if not exists public.organizations (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  slug text not null unique,
  billing_email text,
  vat_number text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

drop trigger if exists trg_organizations_updated_at on public.organizations;
create trigger trg_organizations_updated_at
  before update on public.organizations
  for each row execute function public.set_updated_at();

-- 3. User Profiles (PRD §03, §09, §10: 1:1 with Supabase auth.users)
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null,
  full_name text,
  phone text,
  role text not null default 'customer' check (role in ('customer', 'admin')),
  organization_id uuid references public.organizations(id) on delete set null,
  account_status text not null default 'active' check (account_status in ('active', 'suspended', 'pending')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_profiles_role on public.profiles(role);
create index if not exists idx_profiles_org on public.profiles(organization_id);

drop trigger if exists trg_profiles_updated_at on public.profiles;
create trigger trg_profiles_updated_at
  before update on public.profiles
  for each row execute function public.set_updated_at();

-- Security helper: check admin role without triggering recursive RLS evaluation
create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.profiles
    where id = auth.uid()
      and role = 'admin'
      and account_status = 'active'
  );
$$;

-- Security trigger: prevent customers from escalating their own role or account_status
create or replace function public.prevent_profile_privilege_escalation()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.role() <> 'service_role' and not public.is_admin() then
    if new.role is distinct from old.role then
      raise exception 'Only administrators can change user roles.';
    end if;
    if new.account_status is distinct from old.account_status then
      raise exception 'Only administrators can change account status.';
    end if;
    if new.organization_id is distinct from old.organization_id then
      raise exception 'Only administrators can change organization membership.';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_profiles_prevent_escalation on public.profiles;
create trigger trg_profiles_prevent_escalation
  before update on public.profiles
  for each row execute function public.prevent_profile_privilege_escalation();

-- Auto-provision customer profile whenever a new user signs up via Supabase Auth
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, email, full_name, role, account_status)
  values (
    new.id,
    coalesce(new.email, ''),
    nullif(trim(coalesce(new.raw_user_meta_data ->> 'full_name', '')), ''),
    'customer',
    'active'
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- 4. Print Divisions (PRD §04: 6 core divisions + extensible without code rework)
create table if not exists public.divisions (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  slug text not null unique,
  tagline text not null,
  description text not null,
  sort_order integer not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_divisions_active_sort on public.divisions(is_active, sort_order);

drop trigger if exists trg_divisions_updated_at on public.divisions;
create trigger trg_divisions_updated_at
  before update on public.divisions
  for each row execute function public.set_updated_at();

-- 5. Parameter-Driven Products (PRD §04: one product models many variants; no SKU bloat)
create table if not exists public.products (
  id uuid primary key default gen_random_uuid(),
  division_id uuid not null references public.divisions(id) on delete cascade,
  name text not null,
  slug text not null unique,
  summary text not null,
  parameter_schema jsonb not null,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_products_division on public.products(division_id);
create index if not exists idx_products_active on public.products(is_active);

drop trigger if exists trg_products_updated_at on public.products;
create trigger trg_products_updated_at
  before update on public.products
  for each row execute function public.set_updated_at();

-- 6. Live Work Gallery (PRD §12: real print examples organized by division)
create table if not exists public.gallery_items (
  id uuid primary key default gen_random_uuid(),
  division_id uuid not null references public.divisions(id) on delete cascade,
  product_id uuid references public.products(id) on delete set null,
  title text not null,
  specs_summary text not null,
  image_url text not null,
  sort_order integer not null default 0,
  is_published boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_gallery_division on public.gallery_items(division_id, sort_order);
create index if not exists idx_gallery_published on public.gallery_items(is_published);

drop trigger if exists trg_gallery_updated_at on public.gallery_items;
create trigger trg_gallery_updated_at
  before update on public.gallery_items
  for each row execute function public.set_updated_at();

-- ============================================================================
-- Row Level Security (RLS) Policies (PRD §03, §10, §11)
-- ============================================================================

alter table public.organizations enable row level security;
alter table public.profiles enable row level security;
alter table public.divisions enable row level security;
alter table public.products enable row level security;
alter table public.gallery_items enable row level security;

-- Organizations: members read own org; admins manage all
drop policy if exists "organizations_select_own_or_admin" on public.organizations;
create policy "organizations_select_own_or_admin"
  on public.organizations for select
  using (
    public.is_admin()
    or id in (
      select organization_id from public.profiles where id = auth.uid()
    )
  );

drop policy if exists "organizations_admin_all" on public.organizations;
create policy "organizations_admin_all"
  on public.organizations for all
  using (public.is_admin())
  with check (public.is_admin());

-- Profiles: users read/update own row only; admins manage all
drop policy if exists "profiles_select_own_or_admin" on public.profiles;
create policy "profiles_select_own_or_admin"
  on public.profiles for select
  using (id = auth.uid() or public.is_admin());

drop policy if exists "profiles_update_own_or_admin" on public.profiles;
create policy "profiles_update_own_or_admin"
  on public.profiles for update
  using (id = auth.uid() or public.is_admin())
  with check (id = auth.uid() or public.is_admin());

-- Divisions: public read for active rows; admins manage all
drop policy if exists "divisions_public_read_active" on public.divisions;
create policy "divisions_public_read_active"
  on public.divisions for select
  using (is_active = true or public.is_admin());

drop policy if exists "divisions_admin_write" on public.divisions;
create policy "divisions_admin_write"
  on public.divisions for all
  using (public.is_admin())
  with check (public.is_admin());

-- Products: public read for active rows; admins manage all
drop policy if exists "products_public_read_active" on public.products;
create policy "products_public_read_active"
  on public.products for select
  using (is_active = true or public.is_admin());

drop policy if exists "products_admin_write" on public.products;
create policy "products_admin_write"
  on public.products for all
  using (public.is_admin())
  with check (public.is_admin());

-- Gallery Items: public read for published rows; admins manage all
drop policy if exists "gallery_public_read_published" on public.gallery_items;
create policy "gallery_public_read_published"
  on public.gallery_items for select
  using (is_published = true or public.is_admin());

drop policy if exists "gallery_admin_write" on public.gallery_items;
create policy "gallery_admin_write"
  on public.gallery_items for all
  using (public.is_admin())
  with check (public.is_admin());
