-- BizBook step 2: cost prices move where only permitted people can read them.
-- Run AFTER the app update and after staff-roles.sql. All or nothing.
begin;

create table public.item_costs (
  id uuid primary key,                -- same id as the item
  business_id uuid not null references public.businesses(id),
  unit_cost_kobo bigint not null,
  synced_at timestamptz not null default now()
);
create table public.line_costs (
  id uuid primary key,                -- same id as the sale line or stock movement
  business_id uuid not null references public.businesses(id),
  source text not null check (source in ('sale_lines','stock_movements')),
  unit_cost_kobo bigint not null,
  synced_at timestamptz not null default now()
);
alter table public.item_costs enable row level security;
alter table public.line_costs enable row level security;
create policy item_costs_select on public.item_costs for select to authenticated using (private.can(business_id, 'reports'));
create policy line_costs_select on public.line_costs for select to authenticated using (private.can(business_id, 'reports'));
revoke all on public.item_costs, public.line_costs from anon, authenticated;
grant select on public.item_costs, public.line_costs to authenticated;

create or replace function private.hide_item_cost() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.cost_price_kobo is not null and private.can(new.business_id, 'reports') then
    insert into public.item_costs (id, business_id, unit_cost_kobo) values (new.id, new.business_id, new.cost_price_kobo)
    on conflict (id) do update set unit_cost_kobo = excluded.unit_cost_kobo, synced_at = now()
      where public.item_costs.business_id = excluded.business_id;
  else
    update public.item_costs set synced_at = now() where id = new.id and business_id = new.business_id;
  end if;
  new.cost_price_kobo := null;
  return new;
end $$;

-- Staff never send a cost; the database fills it in from the item.
create or replace function private.hide_line_cost() returns trigger
language plpgsql security definer set search_path = '' as $$
declare c bigint;
begin
  if private.can(new.business_id, 'reports') then c := new.unit_cost_kobo; end if;
  if c is null then
    select unit_cost_kobo into c from public.item_costs where id = new.item_id and business_id = new.business_id;
  end if;
  if c is not null then
    insert into public.line_costs (id, business_id, source, unit_cost_kobo)
    values (new.id, new.business_id, tg_table_name, c) on conflict (id) do nothing;
  end if;
  new.unit_cost_kobo := null;
  return new;
end $$;

-- Move what is already there, without re-sending old rows to devices.
insert into public.item_costs (id, business_id, unit_cost_kobo)
  select id, business_id, cost_price_kobo from public.items where cost_price_kobo is not null;
insert into public.line_costs (id, business_id, source, unit_cost_kobo)
  select id, business_id, 'sale_lines', unit_cost_kobo from public.sale_lines where unit_cost_kobo is not null
  union all
  select id, business_id, 'stock_movements', unit_cost_kobo from public.stock_movements where unit_cost_kobo is not null;

alter table public.items disable trigger user;
alter table public.sale_lines disable trigger user;
alter table public.stock_movements disable trigger user;
update public.items set cost_price_kobo = null where cost_price_kobo is not null;
update public.sale_lines set unit_cost_kobo = null where unit_cost_kobo is not null;
update public.stock_movements set unit_cost_kobo = null where unit_cost_kobo is not null;
alter table public.items enable trigger user;
alter table public.sale_lines enable trigger user;
alter table public.stock_movements enable trigger user;

create trigger items_hide_cost before insert or update on public.items
  for each row execute function private.hide_item_cost();
create trigger sale_lines_hide_cost before insert on public.sale_lines
  for each row execute function private.hide_line_cost();
create trigger stock_movements_hide_cost before insert on public.stock_movements
  for each row execute function private.hide_line_cost();

-- The app does not use this function, and without costs its figures would be wrong.
revoke execute on function public.profit_and_loss(uuid, date, date) from authenticated;

commit;
