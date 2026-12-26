-- BizBook: the end-of-day cash check becomes a saved record. Run after 014. All or nothing.
begin;

-- Each count is kept: who counted, what was expected, and the gap. A count is never edited; to correct it, count again.
create table public.cash_counts (
  id            uuid primary key,
  business_id   uuid not null references public.businesses(id),
  count_date    date not null,
  opening_kobo  bigint not null check (opening_kobo >= 0),
  taken_kobo    bigint not null check (taken_kobo >= 0),
  counted_kobo  bigint not null check (counted_kobo >= 0),
  cash_in_kobo  bigint not null,
  cash_out_kobo bigint not null,
  expected_kobo bigint not null,
  gap_kobo      bigint not null,
  note          text check (note is null or char_length(note) <= 200),
  counted_by    uuid not null,
  created_by    uuid default auth.uid(),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  deleted_at    timestamptz,
  device_id     text,
  synced_at     timestamptz not null default now(),
  check (expected_kobo = opening_kobo + cash_in_kobo - cash_out_kobo - taken_kobo),
  check (gap_kobo = counted_kobo - expected_kobo)
);
alter table public.cash_counts enable row level security;
-- The owner and managers see every count. Everyone else sees only their own.
create policy cash_counts_select on public.cash_counts for select to authenticated
  using (private.is_member(business_id) and (private.can_schedule(business_id) or counted_by = (select auth.uid())));
create policy cash_counts_insert on public.cash_counts for insert to authenticated
  with check (private.is_member(business_id) and counted_by = (select auth.uid()));
create trigger cash_counts_creator before insert on public.cash_counts for each row execute function private.stamp_creator();
create trigger cash_counts_synced before insert or update on public.cash_counts for each row execute function public.set_synced_at();
create trigger cash_counts_append_only before update or delete on public.cash_counts for each row execute function public.block_ledger_changes();
create index cash_counts_pull_idx on public.cash_counts (business_id, synced_at);
create index cash_counts_day_idx on public.cash_counts (business_id, count_date);
revoke all on public.cash_counts from anon, authenticated;
grant select, insert on public.cash_counts to authenticated;
grant select on public.cash_counts to service_role;

alter table public.alert_prefs add column if not exists cash boolean not null default true;

commit;
