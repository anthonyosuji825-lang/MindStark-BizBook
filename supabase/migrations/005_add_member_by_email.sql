-- BizBook step 4: add staff by email. Run in the Supabase SQL Editor. All or nothing.
begin;

create table public.pending_members (
  id           uuid primary key default gen_random_uuid(),
  business_id  uuid not null references public.businesses(id),
  email        text not null,
  display_name text,
  role         text not null check (role in ('manager','staff')),
  permissions  jsonb not null default '{}',
  created_by   uuid not null,
  created_at   timestamptz not null default now(),
  accepted_at  timestamptz
);
create unique index pending_members_one_open on public.pending_members (business_id, lower(email)) where accepted_at is null;
alter table public.pending_members enable row level security;
create policy pending_members_select on public.pending_members for select to authenticated
  using (private.can(business_id, 'team'));
revoke all on public.pending_members from anon, authenticated;
grant select on public.pending_members to authenticated;

-- Does the real work for one confirmed account. Not callable from the app.
create or replace function public.claim_pending_for(p_user uuid)
returns integer language plpgsql security definer set search_path = '' as $$
declare a record; p record; n integer := 0;
begin
  select email, email_confirmed_at, confirmation_sent_at into a from auth.users where id = p_user;
  -- The email must have been confirmed through a real confirmation message.
  if a.email is null or a.email_confirmed_at is null or a.confirmation_sent_at is null then return 0; end if;
  for p in select * from public.pending_members where accepted_at is null and lower(email) = lower(a.email) loop
    insert into public.members (id, business_id, user_id, role, display_name, permissions)
    values (gen_random_uuid(), p.business_id, p_user, p.role, coalesce(p.display_name, ''), p.permissions)
    on conflict (business_id, user_id) do update
      set role = excluded.role, permissions = excluded.permissions, display_name = excluded.display_name,
          deleted_at = null, updated_at = now()
      where public.members.deleted_at is not null;
    update public.pending_members set accepted_at = now() where id = p.id;
    n := n + 1;
  end loop;
  return n;
end $$;

create or replace function public.add_member_by_email(p_business uuid, p_email text, p_name text, p_role text, p_permissions jsonb default '{}')
returns text language plpgsql security definer set search_path = '' as $$
declare e text := lower(trim(p_email)); u record;
begin
  if e !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' or length(e) > 200 then raise exception 'Enter a valid email address.'; end if;
  if p_role not in ('manager','staff') then raise exception 'Choose Staff or Manager.'; end if;
  if not private.is_owner(p_business) then
    if p_role <> 'staff' or not private.can(p_business, 'team') then
      raise exception 'You are not allowed to add this person.';
    end if;
    if exists (select 1 from jsonb_each_text(p_permissions) x where x.value = 'true' and not private.can(p_business, x.key)) then
      raise exception 'You cannot give a permission you do not have.';
    end if;
  end if;
  if exists (select 1 from public.members m join auth.users a on a.id = m.user_id
             where m.business_id = p_business and m.deleted_at is null and lower(a.email) = e) then
    raise exception 'This person is already on your team.';
  end if;
  insert into public.pending_members (business_id, email, display_name, role, permissions, created_by)
  values (p_business, e, nullif(trim(p_name), ''), p_role, p_permissions, auth.uid())
  on conflict (business_id, lower(email)) where accepted_at is null do update
    set display_name = excluded.display_name, role = excluded.role, permissions = excluded.permissions;
  -- Someone who already has a properly confirmed account joins straight away.
  select id into u from auth.users where lower(email) = e and email_confirmed_at is not null and confirmation_sent_at is not null;
  if found then
    perform public.claim_pending_for(u.id);
    return 'added';
  end if;
  return 'pending';
end $$;

create or replace function public.claim_pending()
returns integer language sql security definer set search_path = '' as $$
  select public.claim_pending_for((select auth.uid()));
$$;

create or replace function public.cancel_pending(p_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare p public.pending_members;
begin
  select * into p from public.pending_members where id = p_id and accepted_at is null;
  if not found then return; end if;
  if not private.is_owner(p.business_id) and not (p.role = 'staff' and private.can(p.business_id, 'team')) then
    raise exception 'You are not allowed to cancel this.';
  end if;
  delete from public.pending_members where id = p_id;
end $$;

revoke all on function public.add_member_by_email(uuid, text, text, text, jsonb), public.claim_pending_for(uuid),
  public.claim_pending(), public.cancel_pending(uuid) from public, anon, authenticated;
grant execute on function public.add_member_by_email(uuid, text, text, text, jsonb), public.claim_pending(),
  public.cancel_pending(uuid) to authenticated;

commit;
