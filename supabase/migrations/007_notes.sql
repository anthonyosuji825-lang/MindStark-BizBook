-- BizBook: notes from staff and managers to the owner or manager. Run last. All or nothing.
-- Notes and what happens to them are append-only, like the money records: nothing is edited or deleted.
begin;

-- The owner chooses who staff may write to: {"staff_owner": true, "staff_manager": true}.
alter table public.businesses
  add column if not exists note_rules jsonb check (note_rules is null or jsonb_typeof(note_rules) = 'object');

create or replace function private.my_role(b uuid) returns text
language sql stable security definer set search_path = '' as $$
  select m.role from public.members m
  where m.business_id = b and m.user_id = (select auth.uid()) and m.deleted_at is null
  limit 1;
$$;

-- May the signed-in person write a note to these people, under this business's rules?
create or replace function private.can_note(b uuid, to_owner boolean, to_manager boolean) returns boolean
language sql stable security definer set search_path = '' as $$
  select case private.my_role(b)
    when 'staff' then (to_owner or to_manager)
      and (not to_owner or coalesce((z.note_rules->>'staff_owner')::boolean, true))
      and (not to_manager or coalesce((z.note_rules->>'staff_manager')::boolean, true))
    when 'manager' then to_owner and not to_manager
    else false
  end
  from public.businesses z where z.id = b;
$$;

revoke all on function private.my_role(uuid), private.can_note(uuid, boolean, boolean) from public, anon;
grant execute on function private.my_role(uuid), private.can_note(uuid, boolean, boolean) to authenticated;

create table public.notes (
  id           uuid primary key,
  business_id  uuid not null references public.businesses(id),
  body         text not null check (char_length(btrim(body)) between 3 and 1000),
  kind         text not null check (kind in ('restock','customer','problem','general')),
  item_id      uuid,
  customer_id  uuid,
  to_owner     boolean not null default false,
  to_manager   boolean not null default false,
  check (to_owner or to_manager),
  created_by   uuid default auth.uid(),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  deleted_at   timestamptz,
  device_id    text,
  synced_at    timestamptz not null default now()
);

-- What the people it was sent to did with it: seen, done, reopened, or a reply.
create table public.note_events (
  id           uuid primary key,
  business_id  uuid not null references public.businesses(id),
  note_id      uuid not null references public.notes(id),
  action       text not null check (action in ('seen','done','reopen','reply')),
  body         text check (body is null or char_length(body) <= 1000),
  check (action <> 'reply' or char_length(btrim(coalesce(body, ''))) >= 1),
  created_by   uuid default auth.uid(),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  deleted_at   timestamptz,
  device_id    text,
  synced_at    timestamptz not null default now()
);

alter table public.notes enable row level security;
alter table public.note_events enable row level security;

-- The sender sees their own notes. The owner sees all. A manager sees notes sent to managers.
create policy notes_select on public.notes for select to authenticated using (
  private.is_member(business_id) and (
    created_by = (select auth.uid())
    or private.is_owner(business_id)
    or (to_manager and private.my_role(business_id) = 'manager')));
create policy notes_insert on public.notes for insert to authenticated with check (
  private.can_note(business_id, to_owner, to_manager));

create policy note_events_select on public.note_events for select to authenticated using (
  private.is_member(business_id) and exists (select 1 from public.notes n where n.id = note_id));
create policy note_events_insert on public.note_events for insert to authenticated with check (
  exists (
    select 1 from public.notes n
    where n.id = note_id and n.business_id = note_events.business_id
      and (private.is_owner(n.business_id) or (n.to_manager and private.my_role(n.business_id) = 'manager'))));

do $$
declare t text;
begin
  foreach t in array array['notes','note_events'] loop
    execute format('create trigger %I before insert on public.%I for each row execute function private.stamp_creator()', t||'_creator', t);
    execute format('create trigger %I before insert or update on public.%I for each row execute function public.set_synced_at()', t||'_synced', t);
    execute format('create trigger %I before update or delete on public.%I for each row execute function public.block_ledger_changes()', t||'_append_only', t);
    execute format('create index %I on public.%I (business_id, synced_at)', t||'_pull_idx', t);
  end loop;
end $$;
create index note_events_note_idx on public.note_events (note_id);

revoke all on public.notes, public.note_events from anon, authenticated;
grant select, insert on public.notes, public.note_events to authenticated;

commit;
