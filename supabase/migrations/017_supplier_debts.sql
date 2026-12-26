-- BizBook: money owed to suppliers. Run after 016. All or nothing.
begin;

-- What the business owes a supplier. Never edited: a mistake is cancelled by an opposite row (negative amount, reverses_id).
-- Only the owner and managers can see or add these.
create table public.supplier_debts (
  id           uuid primary key,
  business_id  uuid not null references public.businesses(id),
  supplier     text not null check (char_length(btrim(supplier)) between 1 and 80),
  description  text check (description is null or char_length(description) <= 200),
  amount_kobo  bigint not null check (amount_kobo <> 0),
  occurred_on  date not null,
  due_on       date,
  reverses_id  uuid references public.supplier_debts(id),
  created_by   uuid default auth.uid(),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  deleted_at   timestamptz,
  device_id    text,
  synced_at    timestamptz not null default now()
);
alter table public.supplier_debts enable row level security;
create policy supplier_debts_select on public.supplier_debts for select to authenticated
  using (private.can_schedule(business_id));
create policy supplier_debts_insert on public.supplier_debts for insert to authenticated
  with check (private.can_schedule(business_id));
create trigger supplier_debts_creator before insert on public.supplier_debts for each row execute function private.stamp_creator();
create trigger supplier_debts_synced before insert or update on public.supplier_debts for each row execute function public.set_synced_at();
create trigger supplier_debts_append_only before update or delete on public.supplier_debts for each row execute function public.block_ledger_changes();
create index supplier_debts_pull_idx on public.supplier_debts (business_id, synced_at);
create index supplier_debts_due_idx on public.supplier_debts (business_id, due_on);
revoke all on public.supplier_debts from anon, authenticated;
grant select, insert on public.supplier_debts to authenticated;
grant select on public.supplier_debts to service_role;

-- Money paid towards a debt. A mistake is cancelled by an opposite row.
create table public.supplier_payments (
  id           uuid primary key,
  business_id  uuid not null references public.businesses(id),
  debt_id      uuid not null references public.supplier_debts(id),
  amount_kobo  bigint not null check (amount_kobo <> 0),
  method       text check (method is null or method in ('cash','transfer','pos')),
  occurred_on  date not null,
  reverses_id  uuid references public.supplier_payments(id),
  note         text check (note is null or char_length(note) <= 200),
  created_by   uuid default auth.uid(),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  deleted_at   timestamptz,
  device_id    text,
  synced_at    timestamptz not null default now()
);
alter table public.supplier_payments enable row level security;
create policy supplier_payments_select on public.supplier_payments for select to authenticated
  using (private.can_schedule(business_id));
create policy supplier_payments_insert on public.supplier_payments for insert to authenticated
  with check (private.can_schedule(business_id));
create trigger supplier_payments_creator before insert on public.supplier_payments for each row execute function private.stamp_creator();
create trigger supplier_payments_synced before insert or update on public.supplier_payments for each row execute function public.set_synced_at();
create trigger supplier_payments_append_only before update or delete on public.supplier_payments for each row execute function public.block_ledger_changes();
create index supplier_payments_pull_idx on public.supplier_payments (business_id, synced_at);
create index supplier_payments_debt_idx on public.supplier_payments (debt_id);
revoke all on public.supplier_payments from anon, authenticated;
grant select, insert on public.supplier_payments to authenticated;
grant select on public.supplier_payments to service_role;

alter table public.alert_prefs add column if not exists supplier boolean not null default true;

commit;
