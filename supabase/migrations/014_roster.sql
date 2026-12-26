-- BizBook: the shift roster. Run after 013. All or nothing.
begin;

-- The shifts a business uses ("Morning 8am to 2pm"). The owner and managers set these.
create table public.shift_types (
  id          uuid primary key,
  business_id uuid not null references public.businesses(id),
  name        text not null check (char_length(btrim(name)) between 2 and 30),
  start_time  text not null check (start_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  end_time    text not null check (end_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  position    integer not null default 0,
  created_by  uuid default auth.uid(),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  deleted_at  timestamptz,
  device_id   text,
  synced_at   timestamptz not null default now()
);

-- A week is private until it is published. Staff see only published weeks. Weeks start on Monday.
create table public.roster_weeks (
  id           uuid primary key,
  business_id  uuid not null references public.businesses(id),
  week_start   date not null check (extract(isodow from week_start) = 1),
  published_at timestamptz,
  published_by uuid,
  created_by   uuid default auth.uid(),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  deleted_at   timestamptz,
  device_id    text,
  synced_at    timestamptz not null default now()
);

-- One person, one day. The shift's name and times are copied in, so changing a shift type later never rewrites past weeks.
create table public.roster_entries (
  id          uuid primary key,
  business_id uuid not null references public.businesses(id),
  user_id     uuid not null,
  work_date   date not null,
  kind        text not null check (kind in ('shift','off','leave')),
  type_name   text check (type_name is null or char_length(type_name) <= 30),
  start_time  text check (start_time is null or start_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  end_time    text check (end_time is null or end_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  note        text check (note is null or char_length(note) <= 100),
  updated_by  uuid,
  created_by  uuid default auth.uid(),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  deleted_at  timestamptz,
  device_id   text,
  synced_at   timestamptz not null default now(),
  check (kind <> 'shift' or (type_name is not null and start_time is not null and end_time is not null))
);

alter table public.shift_types enable row level security;
alter table public.roster_weeks enable row level security;
alter table public.roster_entries enable row level security;

create policy shift_types_select on public.shift_types for select to authenticated using (private.is_member(business_id));
create policy shift_types_insert on public.shift_types for insert to authenticated with check (private.can_schedule(business_id));
create policy shift_types_update on public.shift_types for update to authenticated
  using (private.can_schedule(business_id)) with check (private.can_schedule(business_id));

create policy roster_weeks_select on public.roster_weeks for select to authenticated using (private.is_member(business_id));
create policy roster_weeks_insert on public.roster_weeks for insert to authenticated with check (private.can_schedule(business_id));
create policy roster_weeks_update on public.roster_weeks for update to authenticated
  using (private.can_schedule(business_id)) with check (private.can_schedule(business_id));

-- The owner and managers see every entry. Everyone else sees entries only in weeks that have been published.
create policy roster_entries_select on public.roster_entries for select to authenticated using (
  private.can_schedule(business_id) or (
    private.is_member(business_id) and exists (
      select 1 from public.roster_weeks w
      where w.business_id = roster_entries.business_id and w.published_at is not null and w.deleted_at is null
        and w.week_start = date_trunc('week', roster_entries.work_date::timestamp)::date)));
create policy roster_entries_insert on public.roster_entries for insert to authenticated with check (private.can_schedule(business_id));
create policy roster_entries_update on public.roster_entries for update to authenticated
  using (private.can_schedule(business_id)) with check (private.can_schedule(business_id));

do $$
declare t text;
begin
  foreach t in array array['shift_types','roster_weeks','roster_entries'] loop
    execute format('create trigger %I before insert on public.%I for each row execute function private.stamp_creator()', t||'_creator', t);
    execute format('create trigger %I before insert or update on public.%I for each row execute function public.set_synced_at()', t||'_synced', t);
    execute format('create index %I on public.%I (business_id, synced_at)', t||'_pull_idx', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select, insert, update on public.%I to authenticated', t);
    execute format('grant select on public.%I to service_role', t);
  end loop;
end $$;
create index roster_entries_day_idx on public.roster_entries (business_id, work_date);

alter table public.alert_prefs add column if not exists roster boolean not null default true;

commit;
