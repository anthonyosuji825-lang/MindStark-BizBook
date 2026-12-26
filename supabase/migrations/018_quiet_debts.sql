-- BizBook: weekly nudge about customer debts nobody has paid on for a while. Run after 017. All or nothing.
begin;

alter table public.alert_prefs add column if not exists quietdebts boolean not null default true;

-- Customers who still owe money and have not paid for p_quiet_days or more.
-- "Quiet since" is the last payment, or the first credit sale if they have never paid. Only the alert sender may call it.
create or replace function public.alert_quiet_debts(p_day date, p_quiet_days int)
returns table (business_id uuid, customer_id uuid, name text, balance bigint, quiet_days int)
language sql stable security definer set search_path = public as $$
  with owed as (
    select c.business_id, c.id as customer_id, c.name,
      coalesce((select sum(s.total_kobo) from public.sales s where s.customer_id = c.id and s.deleted_at is null), 0)
      - coalesce((select sum(p.amount_kobo) from public.payments p where p.customer_id = c.id and p.deleted_at is null), 0)
      - coalesce((select sum(w.amount_kobo) from public.debt_write_offs w where w.customer_id = c.id and w.deleted_at is null), 0) as balance,
      coalesce(
        (select max(p.occurred_on) from public.payments p where p.customer_id = c.id and p.deleted_at is null and p.amount_kobo > 0),
        (select min(s.occurred_on) from public.sales s where s.customer_id = c.id and s.deleted_at is null and s.reverses_id is null)
      ) as since
    from public.customers c
    where c.deleted_at is null
  )
  select o.business_id, o.customer_id, o.name, o.balance::bigint, (p_day - o.since)::int
  from owed o
  where o.balance > 0 and o.since is not null and (p_day - o.since) >= p_quiet_days
$$;
revoke all on function public.alert_quiet_debts(date, int) from public, anon, authenticated;
grant execute on function public.alert_quiet_debts(date, int) to service_role;
grant select on public.customers, public.sales, public.payments, public.debt_write_offs to service_role;

commit;
