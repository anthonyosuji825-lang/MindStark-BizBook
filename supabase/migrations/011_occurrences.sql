-- BizBook: a log of things that happen in the shop (power cuts, faults, theft). Run after 010. All or nothing.
begin;

create table public.occurrences (
  id          uuid primary key,
  business_id uuid not null references public.businesses(id),
  kind        text not null check (kind in ('power','water','equipment','security','customer','other')),
  note        text check (note is null or char_length(note) <= 500),
  started_at  timestamptz not null,
  ended_at    timestamptz check (ended_at is null or ended_at >= started_at),
  created_by  uuid default auth.uid(),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  deleted_at  timestamptz,
  device_id   text,
  synced_at   timestamptz not null default now()
);
alter table public.occurrences enable row level security;
-- Everyone on the team reads the log and adds to it. The owner, managers, and whoever logged an entry can change it.
create policy occurrences_select on public.occurrences for select to authenticated using (private.is_member(business_id));
create policy occurrences_insert on public.occurrences for insert to authenticated with check (private.is_member(business_id));
create policy occurrences_update on public.occurrences for update to authenticated
  using (private.is_member(business_id) and (private.can_schedule(business_id) or created_by = (select auth.uid())))
  with check (private.is_member(business_id) and (private.can_schedule(business_id) or created_by = (select auth.uid())));
create trigger occurrences_creator before insert on public.occurrences for each row execute function private.stamp_creator();
create trigger occurrences_synced before insert or update on public.occurrences for each row execute function public.set_synced_at();
create index occurrences_pull_idx on public.occurrences (business_id, synced_at);
revoke all on public.occurrences from anon, authenticated;
grant select, insert, update on public.occurrences to authenticated;

-- The alert sender runs as the service role.
grant select on public.occurrences to service_role;
alter table public.alert_prefs add column if not exists occurrences boolean not null default true;

commit;
