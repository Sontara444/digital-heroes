-- =============================================================================
-- 0006 · Proof snapshots & customer write lockdown
-- -----------------------------------------------------------------------------
-- 1. "What is approved matches what is printed" (PRD §06, §08)
--    Each proof now stores an immutable snapshot of the exact design_state it
--    was rendered from. The print engine renders from this snapshot, never from
--    the (editable) saved_designs row.
-- 2. Approval gate cannot be bypassed via the Supabase REST API (PRD §08)
--    Customers may only READ their proofs and approval logs. Creating proofs,
--    approving / requesting changes and writing audit logs happens exclusively
--    in server route handlers (service role) after ownership checks.
-- 3. Orders cannot be fabricated via the Supabase REST API (PRD §05)
--    Customers may only READ their orders / order items. Orders are created
--    exclusively by the server checkout service after pricing + payment.
-- =============================================================================

-- ---------------------------------------------------------------------------
-- 1. Immutable design snapshot on each proof version
-- ---------------------------------------------------------------------------
alter table public.proofs
  add column if not exists design_state jsonb;

comment on column public.proofs.design_state is
  'Immutable snapshot of saved_designs.design_state at the moment this proof version was generated. Print files are rendered from this snapshot.';

-- Best-effort backfill for proofs created before this migration.
update public.proofs p
set design_state = d.design_state
from public.saved_designs d
where p.saved_design_id = d.id
  and p.design_state is null;

-- Once a snapshot is written it can never change (not even by admins).
create or replace function public.prevent_proof_snapshot_mutation()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if old.design_state is not null
     and new.design_state is distinct from old.design_state then
    raise exception 'Proof design snapshots are immutable. Create a new proof version instead.';
  end if;
  if new.version_number is distinct from old.version_number
     or new.saved_design_id is distinct from old.saved_design_id then
    raise exception 'Proof version identity is immutable.';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_proofs_snapshot_immutable on public.proofs;
create trigger trg_proofs_snapshot_immutable
  before update on public.proofs
  for each row execute function public.prevent_proof_snapshot_mutation();

-- ---------------------------------------------------------------------------
-- 2. Proofs & approval logs: customer read-only
-- ---------------------------------------------------------------------------
drop policy if exists "proofs_owner_or_admin" on public.proofs;
drop policy if exists "proofs_select_owner_or_admin" on public.proofs;
create policy "proofs_select_owner_or_admin" on public.proofs
  for select using (user_id = auth.uid() or public.is_admin());

drop policy if exists "proofs_admin_write" on public.proofs;
create policy "proofs_admin_write" on public.proofs
  for all using (public.is_admin())
  with check (public.is_admin());

-- Approval logs are an audit trail: written only by the server (service role).
drop policy if exists "proof_logs_insert_owner_or_admin" on public.proof_approval_logs;

-- ---------------------------------------------------------------------------
-- 3. Orders & order items: customer read-only
-- ---------------------------------------------------------------------------
drop policy if exists "orders_insert_own_or_admin" on public.orders;
drop policy if exists "orders_admin_insert" on public.orders;
create policy "orders_admin_insert" on public.orders
  for insert with check (public.is_admin());

drop policy if exists "order_items_insert_own_or_admin" on public.order_items;
drop policy if exists "order_items_admin_insert" on public.order_items;
create policy "order_items_admin_insert" on public.order_items
  for insert with check (public.is_admin());
