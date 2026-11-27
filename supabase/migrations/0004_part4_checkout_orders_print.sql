-- ============================================================================
-- Digital Heroes — Part 4: Checkout, Orders & Server Print Engine
-- Migration: 0004_part4_checkout_orders_print.sql
--
-- Covers:
--   - PRD §05: Transactional per-order capture, payments, Xero-ready invoices
--   - PRD §07: Server-side print-file & CSV merge outputs (OrderID_ProductType_Date_Output)
--   - PRD §08: Strict approval gate before unlocking print files
--   - PRD §10: Customers NEVER see production print_jobs/print_files
--   - PRD §11: Full 6-stage pipeline (QUOTE -> ORDER -> ARTWORK -> PROOF -> PRODUCTION -> COMPLETED)
-- ============================================================================

-- 1. Orders
create table if not exists public.orders (
  id uuid primary key default gen_random_uuid(),
  order_number text not null unique,
  user_id uuid not null references auth.users(id) on delete restrict,
  organization_id uuid references public.organizations(id) on delete set null,
  pipeline_stage text not null default 'ORDER'
    check (pipeline_stage in ('QUOTE', 'ORDER', 'ARTWORK', 'PROOF', 'PRODUCTION', 'COMPLETED')),
  subtotal_ex_vat numeric(10,2) not null,
  discount_total numeric(10,2) not null default 0,
  vat_total numeric(10,2) not null,
  total_inc_vat numeric(10,2) not null,
  currency text not null default 'GBP',
  shipping_address jsonb not null default '{}'::jsonb,
  files_unlocked boolean not null default false,
  xero_export_payload jsonb not null default '{}'::jsonb,
  is_archived boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_orders_user on public.orders(user_id, created_at desc);
create index if not exists idx_orders_stage on public.orders(pipeline_stage, created_at desc);

drop trigger if exists trg_orders_updated_at on public.orders;
create trigger trg_orders_updated_at
  before update on public.orders
  for each row execute function public.set_updated_at();

-- 2. Order Items
create table if not exists public.order_items (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  product_id uuid not null references public.products(id) on delete restrict,
  saved_design_id uuid references public.saved_designs(id) on delete set null,
  active_proof_id uuid references public.proofs(id) on delete set null,
  configuration_snapshot jsonb not null,
  quantity integer not null check (quantity > 0),
  unit_price_ex_vat numeric(10,2) not null,
  line_total_ex_vat numeric(10,2) not null,
  created_at timestamptz not null default now()
);

create index if not exists idx_order_items_order on public.order_items(order_id);

-- 3. Payments (Transactional only, never recurring subscription)
create table if not exists public.payments (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  provider text not null check (provider in ('stripe', 'sandbox_test')),
  gateway_reference text not null,
  status text not null check (status in ('pending', 'paid', 'failed')),
  amount numeric(10,2) not null,
  currency text not null default 'GBP',
  paid_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists idx_payments_order on public.payments(order_id);

-- 4. Invoices (Xero-ready accounting shape + customer receipts)
create table if not exists public.invoices (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null unique references public.orders(id) on delete cascade,
  invoice_number text not null unique,
  xero_data_shape jsonb not null,
  issued_at timestamptz not null default now()
);

-- 5. Print Jobs (Admin / Production Floor Only — never exposed to customers)
create table if not exists public.print_jobs (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  order_item_id uuid not null references public.order_items(id) on delete cascade,
  status text not null default 'locked'
    check (status in ('locked', 'queued', 'processing', 'ready', 'failed')),
  output_directory text not null,
  unlocked_at timestamptz,
  error_message text,
  created_at timestamptz not null default now()
);

create index if not exists idx_print_jobs_order on public.print_jobs(order_id);

-- 6. Print Files (Per-order PDF/PNG + per-row CSV output files)
create table if not exists public.print_files (
  id uuid primary key default gen_random_uuid(),
  print_job_id uuid not null references public.print_jobs(id) on delete cascade,
  file_name text not null,
  file_type text not null check (file_type in ('pdf', 'png', 'csv_row_pdf', 'csv_row_png')),
  row_index integer,
  storage_path text not null,
  bleed_mm numeric(6,2) not null,
  dpi integer not null,
  file_size_bytes integer not null default 0,
  created_at timestamptz not null default now()
);

create index if not exists idx_print_files_job on public.print_files(print_job_id);

-- 7. Order Pipeline Audit History
create table if not exists public.order_status_history (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  from_stage text,
  to_stage text not null,
  changed_by uuid references auth.users(id) on delete set null,
  notes text,
  changed_at timestamptz not null default now()
);

create index if not exists idx_order_history_order on public.order_status_history(order_id, changed_at desc);

-- 8. Notification Logs
create table if not exists public.notification_logs (
  id uuid primary key default gen_random_uuid(),
  order_id uuid references public.orders(id) on delete cascade,
  user_id uuid references auth.users(id) on delete set null,
  event_type text not null,
  recipient_email text not null,
  status text not null,
  created_at timestamptz not null default now()
);

-- ============================================================================
-- Strict RLS Isolation (PRD §03, §10, §11)
-- ============================================================================
alter table public.orders enable row level security;
alter table public.order_items enable row level security;
alter table public.payments enable row level security;
alter table public.invoices enable row level security;
alter table public.print_jobs enable row level security;
alter table public.print_files enable row level security;
alter table public.order_status_history enable row level security;
alter table public.notification_logs enable row level security;

-- Orders: owners read/create own; admins full access
drop policy if exists "orders_select_own_or_admin" on public.orders;
create policy "orders_select_own_or_admin" on public.orders
  for select using (user_id = auth.uid() or public.is_admin());
drop policy if exists "orders_insert_own_or_admin" on public.orders;
create policy "orders_insert_own_or_admin" on public.orders
  for insert with check (user_id = auth.uid() or public.is_admin());
drop policy if exists "orders_admin_update" on public.orders;
create policy "orders_admin_update" on public.orders
  for update using (public.is_admin());

-- Order items: owners read own; admins manage
drop policy if exists "order_items_select_own_or_admin" on public.order_items;
create policy "order_items_select_own_or_admin" on public.order_items
  for select using (
    public.is_admin()
    or exists (select 1 from public.orders o where o.id = order_id and o.user_id = auth.uid())
  );
drop policy if exists "order_items_insert_own_or_admin" on public.order_items;
create policy "order_items_insert_own_or_admin" on public.order_items
  for insert with check (
    public.is_admin()
    or exists (select 1 from public.orders o where o.id = order_id and o.user_id = auth.uid())
  );

-- Payments & Invoices: owner read; admin full
drop policy if exists "payments_select_own_or_admin" on public.payments;
create policy "payments_select_own_or_admin" on public.payments
  for select using (
    public.is_admin()
    or exists (select 1 from public.orders o where o.id = order_id and o.user_id = auth.uid())
  );
drop policy if exists "payments_admin_write" on public.payments;
create policy "payments_admin_write" on public.payments
  for all using (public.is_admin()) with check (public.is_admin());

drop policy if exists "invoices_select_own_or_admin" on public.invoices;
create policy "invoices_select_own_or_admin" on public.invoices
  for select using (
    public.is_admin()
    or exists (select 1 from public.orders o where o.id = order_id and o.user_id = auth.uid())
  );
drop policy if exists "invoices_admin_write" on public.invoices;
create policy "invoices_admin_write" on public.invoices
  for all using (public.is_admin()) with check (public.is_admin());

-- Print Jobs & Print Files: STRICTLY ADMIN ONLY (PRD §10: customer NEVER sees production files)
drop policy if exists "print_jobs_admin_only" on public.print_jobs;
create policy "print_jobs_admin_only" on public.print_jobs
  for all using (public.is_admin()) with check (public.is_admin());

drop policy if exists "print_files_admin_only" on public.print_files;
create policy "print_files_admin_only" on public.print_files
  for all using (public.is_admin()) with check (public.is_admin());

-- Order history & Notification logs
drop policy if exists "order_history_select_own_or_admin" on public.order_status_history;
create policy "order_history_select_own_or_admin" on public.order_status_history
  for select using (
    public.is_admin()
    or exists (select 1 from public.orders o where o.id = order_id and o.user_id = auth.uid())
  );
drop policy if exists "order_history_admin_write" on public.order_status_history;
create policy "order_history_admin_write" on public.order_status_history
  for all using (public.is_admin()) with check (public.is_admin());

drop policy if exists "notification_logs_admin_only" on public.notification_logs;
create policy "notification_logs_admin_only" on public.notification_logs
  for select using (user_id = auth.uid() or public.is_admin());

-- Private print-outputs bucket (Admin/Service-role only)
insert into storage.buckets (id, name, public)
values ('print-outputs', 'print-outputs', false)
on conflict (id) do nothing;
