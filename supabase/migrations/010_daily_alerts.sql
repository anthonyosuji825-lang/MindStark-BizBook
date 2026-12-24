-- BizBook: end-of-day sales alert and low-stock alert. Run after 009. All or nothing.
begin;

alter table public.alert_prefs
  add column if not exists daily    boolean not null default true,
  add column if not exists lowstock boolean not null default true;

-- Today's sales per business, after cancelled sales are taken off. Only the alert sender may call it.
create or replace function public.alert_day_sales(p_day date)
returns table (business_id uuid, sales_count bigint, sales_total bigint)
language sql stable security definer set search_path = public as $$
  select s.business_id,
         count(*) filter (where s.reverses_id is null) - count(*) filter (where s.reverses_id is not null),
         coalesce(sum(s.total_kobo), 0)::bigint
  from public.sales s
  where s.occurred_on = p_day
  group by s.business_id
$$;

-- Items at or below their reorder level, with how many are left.
create or replace function public.alert_low_stock()
returns table (business_id uuid, item_id uuid, name text, unit text, on_hand numeric, reorder_level numeric)
language sql stable security definer set search_path = public as $$
  select i.business_id, i.id, i.name, i.base_unit,
         coalesce(sum(m.change_qty), 0), i.reorder_level
  from public.items i
  left join public.stock_movements m on m.item_id = i.id
  where i.deleted_at is null and i.tracks_stock and i.reorder_level is not null
  group by i.id
  having coalesce(sum(m.change_qty), 0) <= i.reorder_level
$$;

revoke all on function public.alert_day_sales(date), public.alert_low_stock() from public, anon, authenticated;
grant execute on function public.alert_day_sales(date), public.alert_low_stock() to service_role;
grant select on public.items, public.stock_movements to service_role;

commit;
