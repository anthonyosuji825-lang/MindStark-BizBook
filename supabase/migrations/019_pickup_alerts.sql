-- BizBook: morning alert for work that is due for pickup today or is already late. Run after 012. All or nothing.
begin;

alter table public.alert_prefs add column if not exists pickups boolean not null default true;

-- Open jobs per business that are due today or earlier, with the first few customer names.
-- A job whose sale was cancelled is left out. Only the alert sender may call this.
create or replace function public.alert_pickups(p_day date)
returns table (business_id uuid, business_type text, due_today bigint, overdue bigint, names text[])
language sql stable security definer set search_path = public as $$
  select j.business_id, b.business_type,
         count(*) filter (where j.due_on = p_day),
         count(*) filter (where j.due_on < p_day),
         (array_agg(c.name order by j.due_on, c.name) filter (where c.name is not null))[1:3]
  from public.jobs j
  join public.businesses b on b.id = j.business_id and b.deleted_at is null
  left join public.customers c on c.id = j.customer_id
  where j.deleted_at is null and j.status <> 'collected' and j.due_on is not null and j.due_on <= p_day
    and not exists (select 1 from public.sales r where r.reverses_id = j.sale_id and r.deleted_at is null)
  group by j.business_id, b.business_type
$$;

revoke all on function public.alert_pickups(date) from public, anon, authenticated;
grant execute on function public.alert_pickups(date) to service_role;
grant select on public.jobs, public.customers, public.businesses to service_role;

commit;
