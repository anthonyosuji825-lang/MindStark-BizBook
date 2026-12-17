-- BizBook step 1: owner, manager and staff access rules.
-- Back up first. The whole script runs as one transaction: if anything fails, nothing changes.
begin;

alter table public.members drop constraint members_role_check;
alter table public.members add constraint members_role_check check (role in ('owner','manager','staff'));
alter table public.members add column if not exists permissions jsonb not null default '{}';

-- Owner: everything. Manager: yes unless switched off. Staff: no unless switched on.
create or replace function private.can(b uuid, p text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.members m
    where m.business_id = b and m.user_id = (select auth.uid()) and m.deleted_at is null
      and (m.role = 'owner' or coalesce((m.permissions->>p)::boolean, m.role = 'manager'))
  );
$$;

-- Was this sale of mine cancelled by someone else? Staff need to see that reversal.
create or replace function private.my_sale(s uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.sales where id = s and created_by = (select auth.uid()));
$$;

revoke all on function private.can(uuid, text), private.my_sale(uuid) from public, anon;
grant execute on function private.can(uuid, text), private.my_sale(uuid) to authenticated;

-- Nobody can record something in another person's name.
create or replace function private.stamp_creator() returns trigger
language plpgsql set search_path = '' as $$
begin
  if (select auth.uid()) is not null then new.created_by := (select auth.uid()); end if;
  return new;
end $$;
do $$
declare t text;
begin
  foreach t in array array['sales','sale_lines','payments','purchases','stock_movements','expenses','owner_drawings','debt_write_offs'] loop
    execute format('create trigger %I before insert on public.%I for each row execute function private.stamp_creator()', t||'_creator', t);
  end loop;
end $$;

-- Sales and payments: staff see their own, plus customer records (needed for balances).
drop policy sales_select on public.sales;
create policy sales_select on public.sales for select to authenticated using (
  private.can(business_id, 'reports') or (private.is_member(business_id) and (
    created_by = auth.uid() or customer_id is not null or private.my_sale(reverses_id))));
drop policy sales_insert on public.sales;
create policy sales_insert on public.sales for insert to authenticated with check (
  private.is_member(business_id) and ((reverses_id is null and total_kobo > 0) or private.can(business_id, 'cancel')));

drop policy sale_lines_select on public.sale_lines;
create policy sale_lines_select on public.sale_lines for select to authenticated using (
  private.is_member(business_id) and exists (select 1 from public.sales s where s.id = sale_id));
drop policy sale_lines_insert on public.sale_lines;
create policy sale_lines_insert on public.sale_lines for insert to authenticated with check (
  private.is_member(business_id) and (quantity > 0 or private.can(business_id, 'cancel')));

drop policy payments_select on public.payments;
create policy payments_select on public.payments for select to authenticated using (
  private.can(business_id, 'reports') or (private.is_member(business_id) and (
    created_by = auth.uid() or customer_id is not null or private.my_sale(sale_id))));
drop policy payments_insert on public.payments;
create policy payments_insert on public.payments for insert to authenticated with check (
  private.is_member(business_id) and ((reverses_id is null and amount_kobo > 0) or private.can(business_id, 'cancel')));

-- Items and prices.
drop policy items_insert on public.items;
create policy items_insert on public.items for insert to authenticated with check (private.can(business_id, 'catalog'));
drop policy items_update on public.items;
create policy items_update on public.items for update to authenticated
  using (private.can(business_id, 'catalog')) with check (private.can(business_id, 'catalog'));
drop policy item_units_insert on public.item_units;
create policy item_units_insert on public.item_units for insert to authenticated with check (private.can(business_id, 'catalog'));
drop policy item_units_update on public.item_units;
create policy item_units_update on public.item_units for update to authenticated
  using (private.can(business_id, 'catalog')) with check (private.can(business_id, 'catalog'));

-- Stock: anyone selling takes stock out. Putting it back or changing it needs permission.
drop policy stock_movements_insert on public.stock_movements;
create policy stock_movements_insert on public.stock_movements for insert to authenticated with check (
  private.can(business_id, 'stock')
  or (private.is_member(business_id) and reason = 'sale' and change_qty < 0)
  or (reason = 'return' and private.can(business_id, 'cancel'))
  or (reason = 'opening' and private.can(business_id, 'catalog')));

-- Private money records.
do $$
declare r record;
begin
  for r in select * from (values ('purchases','stock'), ('expenses','expenses'), ('owner_drawings','reports')) v(t, p) loop
    execute format('drop policy %I on public.%I', r.t||'_select', r.t);
    execute format('create policy %I on public.%I for select to authenticated using (private.can(business_id, %L))', r.t||'_select', r.t, r.p);
    execute format('drop policy %I on public.%I', r.t||'_insert', r.t);
    execute format('create policy %I on public.%I for insert to authenticated with check (private.can(business_id, %L))', r.t||'_insert', r.t, r.p);
  end loop;
end $$;
drop policy debt_write_offs_insert on public.debt_write_offs;
create policy debt_write_offs_insert on public.debt_write_offs for insert to authenticated with check (private.can(business_id, 'debts'));

-- Business settings and team.
drop policy businesses_update on public.businesses;
create policy businesses_update on public.businesses for update to authenticated
  using (private.can(id, 'settings')) with check (private.can(id, 'settings'));
drop policy members_insert on public.members;
create policy members_insert on public.members for insert to authenticated with check (
  private.is_owner(business_id) or (user_id = auth.uid() and exists (
    select 1 from public.businesses b where b.id = business_id and b.created_by = auth.uid())));
drop policy members_update on public.members;
-- Managers may change staff only. Nobody but the owner can touch an owner or manager.
create policy members_update on public.members for update to authenticated
  using (private.is_owner(business_id) or (role = 'staff' and private.can(business_id, 'team')))
  with check (private.is_owner(business_id) or (role = 'staff' and private.can(business_id, 'team')));

-- A manager cannot hand out a permission they do not have.
create or replace function private.check_grant() returns trigger
language plpgsql set search_path = '' as $$
begin
  if auth.uid() is not null and not private.is_owner(new.business_id) and exists (
    select 1 from jsonb_each_text(new.permissions) e
    where e.value = 'true' and not private.can(new.business_id, e.key)
  ) then
    raise exception 'You cannot give a permission you do not have.';
  end if;
  return new;
end $$;
create trigger members_grant before update on public.members for each row execute function private.check_grant();

-- One-time invite codes, valid for 24 hours. Reached only through the two functions below.
create table public.invites (
  code        text primary key,
  business_id uuid not null references public.businesses(id),
  role        text not null check (role in ('manager','staff')),
  permissions jsonb not null default '{}',
  created_by  uuid not null,
  expires_at  timestamptz not null default now() + interval '24 hours',
  used_at     timestamptz
);
alter table public.invites enable row level security;
revoke all on public.invites from anon, authenticated;

create or replace function public.create_invite(p_business uuid, p_role text, p_permissions jsonb default '{}')
returns text language plpgsql security definer set search_path = '' as $$
declare c text := upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 12));
begin
  if not private.is_owner(p_business) then
    if p_role <> 'staff' or not private.can(p_business, 'team') then
      raise exception 'You are not allowed to invite this person.';
    end if;
    if exists (select 1 from jsonb_each_text(p_permissions) e where e.value = 'true' and not private.can(p_business, e.key)) then
      raise exception 'You cannot give a permission you do not have.';
    end if;
  end if;
  insert into public.invites (code, business_id, role, permissions, created_by)
  values (c, p_business, p_role, p_permissions, auth.uid());
  return c;
end $$;

create or replace function public.accept_invite(p_code text, p_name text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare i public.invites;
begin
  if auth.uid() is null then raise exception 'Sign in first.'; end if;
  update public.invites set used_at = now()
    where code = upper(trim(p_code)) and used_at is null and expires_at > now() returning * into i;
  if not found then raise exception 'This code is wrong, used or expired.'; end if;
  insert into public.members (id, business_id, user_id, role, display_name, permissions)
  values (gen_random_uuid(), i.business_id, auth.uid(), i.role, p_name, i.permissions)
  on conflict (business_id, user_id) do update
    set role = excluded.role, permissions = excluded.permissions, display_name = excluded.display_name,
        deleted_at = null, updated_at = now()
    where public.members.deleted_at is not null;   -- never changes someone who is still active
  return i.business_id;
end $$;

revoke all on function public.create_invite(uuid, text, jsonb), public.accept_invite(text, text) from public, anon;
grant execute on function public.create_invite(uuid, text, jsonb), public.accept_invite(text, text) to authenticated;

commit;
