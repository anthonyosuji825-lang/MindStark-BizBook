-- BizBook: business policy (the written rules) with owner approval. Run after 012. All or nothing.
begin;

-- Business policy is the one permission a manager does NOT start with. The owner has to switch it on.
create or replace function private.can(b uuid, p text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.members m
    where m.business_id = b and m.user_id = (select auth.uid()) and m.deleted_at is null
      and (m.role = 'owner' or coalesce((m.permissions->>p)::boolean, m.role = 'manager' and p <> 'policy'))
  );
$$;

-- The rules themselves. Only the owner writes here: a manager's edit is a proposal in policy_changes until the owner approves it.
create table public.policies (
  id          uuid primary key,
  business_id uuid not null references public.businesses(id),
  category    text not null check (char_length(category) between 1 and 40),
  title       text not null check (char_length(title) between 2 and 80),
  body        text not null default '' check (char_length(body) <= 1000),
  audience    text not null default 'all' check (audience in ('all','staff','managers')),
  position    integer not null default 0,
  created_by  uuid default auth.uid(),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  deleted_at  timestamptz,
  device_id   text,
  synced_at   timestamptz not null default now()
);
alter table public.policies enable row level security;
-- Everyone reads the rules meant for them. Rules for managers are hidden from staff.
create policy policies_select on public.policies for select to authenticated
  using (private.is_member(business_id) and (audience <> 'managers' or private.my_role(business_id) in ('owner','manager')));
create policy policies_insert on public.policies for insert to authenticated with check (private.is_owner(business_id));
create policy policies_update on public.policies for update to authenticated
  using (private.is_owner(business_id)) with check (private.is_owner(business_id));
create trigger policies_creator before insert on public.policies for each row execute function private.stamp_creator();
create trigger policies_synced before insert or update on public.policies for each row execute function public.set_synced_at();
create index policies_pull_idx on public.policies (business_id, synced_at);
revoke all on public.policies from anon, authenticated;
grant select, insert, update on public.policies to authenticated;

-- Every proposed change, and what became of it. This is also the history of the rules.
create table public.policy_changes (
  id            uuid primary key,
  business_id   uuid not null references public.businesses(id),
  policy_id     uuid not null,
  action        text not null check (action in ('add','edit','remove')),
  status        text not null check (status in ('pending','approved','rejected','withdrawn')),
  category      text not null check (char_length(category) between 1 and 40),
  title         text not null check (char_length(title) between 2 and 80),
  body          text not null default '' check (char_length(body) <= 1000),
  audience      text not null default 'all' check (audience in ('all','staff','managers')),
  prev_category text,
  prev_title    text,
  prev_body     text,
  prev_audience text,
  proposed_by   uuid not null,
  decided_by    uuid,
  decided_at    timestamptz,
  decision_note text check (decision_note is null or char_length(decision_note) <= 300),
  created_by    uuid default auth.uid(),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  deleted_at    timestamptz,
  device_id     text,
  synced_at     timestamptz not null default now()
);
alter table public.policy_changes enable row level security;
-- Only the owner and managers with the permission see proposals. Staff never see drafts.
create policy policy_changes_select on public.policy_changes for select to authenticated using (private.can(business_id, 'policy'));
-- A manager may only file a proposal in their own name. (The app saves with an upsert, and the database checks this rule on
-- every upsert, so it also lets a manager's withdrawal through. The update guard below decides what may really change.)
create policy policy_changes_insert on public.policy_changes for insert to authenticated
  with check (private.is_owner(business_id) or (private.can(business_id, 'policy') and status in ('pending','withdrawn') and proposed_by = (select auth.uid())));
create policy policy_changes_update on public.policy_changes for update to authenticated
  using (private.is_owner(business_id) or (private.can(business_id, 'policy') and proposed_by = (select auth.uid())))
  with check (private.is_owner(business_id) or (private.can(business_id, 'policy') and proposed_by = (select auth.uid())));

-- A manager can do one thing to a proposal: withdraw their own that is still waiting. Only the owner decides.
create function private.policy_change_guard() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if private.is_owner(old.business_id) then return new; end if;
  if old.proposed_by = (select auth.uid()) and old.status = 'pending' and new.status = 'withdrawn'
     and new.policy_id = old.policy_id and new.action = old.action and new.category = old.category and new.title = old.title
     and new.body = old.body and new.audience = old.audience and new.proposed_by = old.proposed_by
     and new.decided_by is null and new.decided_at is null and new.decision_note is null then
    return new;
  end if;
  raise exception 'Only the owner can decide a rule change.' using errcode = '42501';
end $$;
revoke all on function private.policy_change_guard() from public, anon, authenticated;
create trigger policy_changes_guard before update on public.policy_changes for each row execute function private.policy_change_guard();
create trigger policy_changes_creator before insert on public.policy_changes for each row execute function private.stamp_creator();
create trigger policy_changes_synced before insert or update on public.policy_changes for each row execute function public.set_synced_at();
create index policy_changes_pull_idx on public.policy_changes (business_id, synced_at);
revoke all on public.policy_changes from anon, authenticated;
grant select, insert, update on public.policy_changes to authenticated;

-- The alert sender runs as the service role.
grant select on public.policies, public.policy_changes to service_role;
alter table public.alert_prefs add column if not exists policy boolean not null default true;
alter table public.alert_prefs add column if not exists rules boolean not null default true;

commit;
