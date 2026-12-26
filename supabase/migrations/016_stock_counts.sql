-- BizBook: stock counts. Run after 015. All or nothing.
begin;

-- A count of what is on the shelf against what BizBook says. The lines are kept inside the count.
-- A count by the owner or a manager can adjust the stock straight away. A count by staff waits for their review.
create table public.stock_counts (
  id            uuid primary key,
  business_id   uuid not null references public.businesses(id),
  count_date    date not null,
  counted_by    uuid not null,
  status        text not null check (status in ('pending','applied','dismissed')),
  lines         jsonb not null check (jsonb_typeof(lines) = 'array' and jsonb_array_length(lines) between 1 and 2000),
  counted_items integer not null check (counted_items >= 1),
  differ_items  integer not null check (differ_items >= 0),
  loss_kobo     bigint not null check (loss_kobo >= 0),
  extra_kobo    bigint not null check (extra_kobo >= 0),
  note          text check (note is null or char_length(note) <= 300),
  reviewed_by   uuid,
  reviewed_at   timestamptz,
  created_by    uuid default auth.uid(),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  deleted_at    timestamptz,
  device_id     text,
  synced_at     timestamptz not null default now()
);
alter table public.stock_counts enable row level security;
-- The owner and managers see every count. Others see their own.
create policy stock_counts_select on public.stock_counts for select to authenticated
  using (private.is_member(business_id) and (private.can_schedule(business_id) or counted_by = (select auth.uid())));
-- Whoever may handle stock can count. Only the owner or a manager may file a count that is already settled.
-- (The app saves with an upsert, and the database checks this rule on every upsert, so it also lets a reviewer's decision through.)
create policy stock_counts_insert on public.stock_counts for insert to authenticated
  with check (private.can(business_id, 'stock')
    and (private.can_schedule(business_id)
         or (counted_by = (select auth.uid()) and (status = 'pending' or (status = 'applied' and differ_items = 0)))));
create policy stock_counts_update on public.stock_counts for update to authenticated
  using (private.can_schedule(business_id)) with check (private.can_schedule(business_id));

-- A count can only be settled once, and what was counted never changes afterwards.
create function private.stock_count_guard() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if old.status <> 'pending' then raise exception 'This count has already been settled.' using errcode = '42501'; end if;
  if new.lines is distinct from old.lines or new.counted_by <> old.counted_by or new.count_date <> old.count_date
     or new.counted_items <> old.counted_items or new.differ_items <> old.differ_items or new.loss_kobo <> old.loss_kobo or new.extra_kobo <> old.extra_kobo then
    raise exception 'A count cannot be changed once it is saved.' using errcode = '42501';
  end if;
  return new;
end $$;
revoke all on function private.stock_count_guard() from public, anon, authenticated;
create trigger stock_counts_guard before update on public.stock_counts for each row execute function private.stock_count_guard();
create trigger stock_counts_creator before insert on public.stock_counts for each row execute function private.stamp_creator();
create trigger stock_counts_synced before insert or update on public.stock_counts for each row execute function public.set_synced_at();
create index stock_counts_pull_idx on public.stock_counts (business_id, synced_at);
revoke all on public.stock_counts from anon, authenticated;
grant select, insert, update on public.stock_counts to authenticated;
grant select on public.stock_counts to service_role;

alter table public.alert_prefs add column if not exists stockcount boolean not null default true;

commit;
