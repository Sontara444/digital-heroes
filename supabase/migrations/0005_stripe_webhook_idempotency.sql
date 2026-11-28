-- ============================================================================
-- Digital Heroes — Stripe Webhook Idempotency & Lookup Optimization
-- Migration: 0005_stripe_webhook_idempotency.sql
-- ============================================================================

-- 1. Track processed Stripe webhook event IDs to guarantee idempotency across retries
create table if not exists public.stripe_webhook_events (
  event_id text primary key,
  event_type text not null,
  gateway_reference text,
  order_id uuid references public.orders(id) on delete set null,
  payment_status text,
  status text not null default 'processing'
    check (status in ('processing', 'processed', 'ignored')),
  processed_at timestamptz not null default now()
);

create index if not exists idx_stripe_webhook_events_order
  on public.stripe_webhook_events(order_id);

alter table public.stripe_webhook_events enable row level security;

drop policy if exists "stripe_webhook_events_admin_only" on public.stripe_webhook_events;
create policy "stripe_webhook_events_admin_only" on public.stripe_webhook_events
  for all using (public.is_admin()) with check (public.is_admin());

-- 2. Speed up webhook lookups by Stripe Checkout Session ID
create index if not exists idx_payments_gateway_reference
  on public.payments(gateway_reference);
