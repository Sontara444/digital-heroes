-- ============================================================================
-- Digital Heroes — Part 3: Online Designer & Proof Management
-- Migration: 0003_part3_designer_proofs.sql
--
-- Covers:
--   - PRD §06: Constrained designer state, finished artwork uploads (PDF/SVG/AI/PNG),
--              and saved customer designs
--   - PRD §07: CSV variable-data assets
--   - PRD §08: Versioned proofs (v1, v2...), change requests, immutable approval logs,
--              and strict approval gate before print-ready files unlock
-- ============================================================================

-- 1. Design Assets (logos, finished artwork uploads, CSV variable-data files)
create table if not exists public.design_assets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  asset_type text not null check (asset_type in ('logo', 'finished_artwork', 'csv_data')),
  file_name text not null,
  file_format text not null,
  file_size_bytes integer not null check (file_size_bytes > 0),
  storage_path text not null,
  validation_metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists idx_design_assets_user on public.design_assets(user_id);

-- 2. Saved Designs (PRD §06, §09, §10: stored artwork + score/configuration summary)
create table if not exists public.saved_designs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  organization_id uuid references public.organizations(id) on delete set null,
  product_id uuid not null references public.products(id) on delete restrict,
  template_id uuid references public.product_templates(id) on delete set null,
  title text not null,
  configuration_snapshot jsonb not null,
  design_state jsonb not null,
  uploaded_asset_id uuid references public.design_assets(id) on delete set null,
  csv_asset_id uuid references public.design_assets(id) on delete set null,
  design_score_meta jsonb not null default '{"readinessScore":100,"printAreaVerified":true}'::jsonb,
  preview_svg text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_saved_designs_user on public.saved_designs(user_id, created_at desc);

drop trigger if exists trg_saved_designs_updated_at on public.saved_designs;
create trigger trg_saved_designs_updated_at
  before update on public.saved_designs
  for each row execute function public.set_updated_at();

-- 3. Versioned Proofs (PRD §08: v1, v2... stored against design/order + approval gate)
create table if not exists public.proofs (
  id uuid primary key default gen_random_uuid(),
  saved_design_id uuid not null references public.saved_designs(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  version_number integer not null check (version_number > 0),
  version_label text not null,
  preview_svg text not null,
  status text not null default 'pending_review'
    check (status in ('pending_review', 'changes_requested', 'approved')),
  revision_notes text,
  approved_by uuid references auth.users(id) on delete set null,
  approved_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(saved_design_id, version_number)
);

create index if not exists idx_proofs_design on public.proofs(saved_design_id, version_number desc);
create index if not exists idx_proofs_user on public.proofs(user_id);

drop trigger if exists trg_proofs_updated_at on public.proofs;
create trigger trg_proofs_updated_at
  before update on public.proofs
  for each row execute function public.set_updated_at();

-- 4. Immutable Proof Approval Logs (PRD §08: who approved/revised which version and when)
create table if not exists public.proof_approval_logs (
  id uuid primary key default gen_random_uuid(),
  proof_id uuid not null references public.proofs(id) on delete cascade,
  version_number integer not null,
  user_id uuid not null references auth.users(id) on delete restrict,
  action text not null check (action in ('submitted', 'requested_changes', 'approved')),
  notes text,
  acted_at timestamptz not null default now()
);

create index if not exists idx_proof_logs_proof on public.proof_approval_logs(proof_id, acted_at desc);

-- ============================================================================
-- RLS Policies (Strict owner & admin isolation)
-- ============================================================================
alter table public.design_assets enable row level security;
alter table public.saved_designs enable row level security;
alter table public.proofs enable row level security;
alter table public.proof_approval_logs enable row level security;

drop policy if exists "design_assets_owner_or_admin" on public.design_assets;
create policy "design_assets_owner_or_admin" on public.design_assets
  for all using (user_id = auth.uid() or public.is_admin())
  with check (user_id = auth.uid() or public.is_admin());

drop policy if exists "saved_designs_owner_or_admin" on public.saved_designs;
create policy "saved_designs_owner_or_admin" on public.saved_designs
  for all using (user_id = auth.uid() or public.is_admin())
  with check (user_id = auth.uid() or public.is_admin());

drop policy if exists "proofs_owner_or_admin" on public.proofs;
create policy "proofs_owner_or_admin" on public.proofs
  for all using (user_id = auth.uid() or public.is_admin())
  with check (user_id = auth.uid() or public.is_admin());

drop policy if exists "proof_logs_select_owner_or_admin" on public.proof_approval_logs;
create policy "proof_logs_select_owner_or_admin" on public.proof_approval_logs
  for select using (
    public.is_admin()
    or exists (
      select 1 from public.proofs p
      where p.id = proof_id and p.user_id = auth.uid()
    )
  );

drop policy if exists "proof_logs_insert_owner_or_admin" on public.proof_approval_logs;
create policy "proof_logs_insert_owner_or_admin" on public.proof_approval_logs
  for insert with check (
    user_id = auth.uid() or public.is_admin()
  );

-- Private storage buckets for uploaded artwork & CSV datasets
insert into storage.buckets (id, name, public)
values
  ('design-uploads', 'design-uploads', false),
  ('csv-datasets', 'csv-datasets', false)
on conflict (id) do nothing;
