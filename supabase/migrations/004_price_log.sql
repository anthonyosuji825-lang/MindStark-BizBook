-- BizBook step 3: a record of every selling-price change. Run last. All or nothing.
begin;

create table public.price_log (
  id          uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id),
  item_id     uuid not null,
  old_kobo    bigint not null,
  new_kobo    bigint not null,
  changed_by  uuid,
  changed_at  timestamptz not null default now()
);
create index price_log_business_idx on public.price_log (business_id, changed_at desc);
alter table public.price_log enable row level security;
create policy price_log_select on public.price_log for select to authenticated using (private.can(business_id, 'reports'));
revoke all on public.price_log from anon, authenticated;
grant select on public.price_log to authenticated;

create or replace function private.log_price() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.sell_price_kobo is distinct from old.sell_price_kobo then
    insert into public.price_log (business_id, item_id, old_kobo, new_kobo, changed_by)
    values (new.business_id, new.id, old.sell_price_kobo, new.sell_price_kobo, auth.uid());
  end if;
  return new;
end $$;
create trigger items_log_price after update on public.items for each row execute function private.log_price();

commit;
