-- BizBook: clock in and out. Run after 011. All or nothing.
begin;

create table public.attendance (
  id              uuid primary key,
  business_id     uuid not null references public.businesses(id),
  user_id         uuid not null,
  clock_in_at     timestamptz not null,
  clock_out_at    timestamptz check (clock_out_at is null or clock_out_at > clock_in_at),
  orig_in_at      timestamptz,
  orig_out_at     timestamptz,
  correction_note text check (correction_note is null or char_length(correction_note) <= 300),
  corrected_by    uuid,
  created_by      uuid default auth.uid(),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  deleted_at      timestamptz,
  device_id       text,
  synced_at       timestamptz not null default now()
);
alter table public.attendance enable row level security;

-- Everyone on the team can see the attendance of the shop.
create policy attendance_select on public.attendance for select to authenticated using (private.is_member(business_id));
-- You clock yourself in. Only the owner or a manager can add a day for someone else.
-- (The app saves with an upsert, and the database checks the insert rule even when a clock-out only updates a row, so the rule cannot mention clock_out_at.)
create policy attendance_insert on public.attendance for insert to authenticated
  with check (private.is_member(business_id) and (private.can_schedule(business_id) or user_id = (select auth.uid())));
create policy attendance_update on public.attendance for update to authenticated
  using (private.is_member(business_id) and (private.can_schedule(business_id) or user_id = (select auth.uid())))
  with check (private.is_member(business_id) and (private.can_schedule(business_id) or user_id = (select auth.uid())));

-- Someone who is not an owner or manager may only close their own open shift. Nothing else about the row can change.
create function private.attendance_guard() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if private.can_schedule(old.business_id) then return new; end if;
  if old.user_id = (select auth.uid()) and old.clock_out_at is null and old.deleted_at is null
     and new.user_id = old.user_id and new.business_id = old.business_id
     and new.clock_in_at = old.clock_in_at and new.orig_in_at is not distinct from old.orig_in_at
     and new.orig_out_at is not distinct from old.orig_out_at and new.correction_note is not distinct from old.correction_note
     and new.corrected_by is not distinct from old.corrected_by and new.deleted_at is null then
    return new;
  end if;
  raise exception 'Only the owner or a manager can change a time.' using errcode = '42501';
end $$;
revoke all on function private.attendance_guard() from public, anon, authenticated;
create trigger attendance_guard before update on public.attendance for each row execute function private.attendance_guard();

create trigger attendance_creator before insert on public.attendance for each row execute function private.stamp_creator();
create trigger attendance_synced before insert or update on public.attendance for each row execute function public.set_synced_at();
create index attendance_pull_idx on public.attendance (business_id, synced_at);
create index attendance_day_idx on public.attendance (business_id, clock_in_at);
revoke all on public.attendance from anon, authenticated;
grant select, insert, update on public.attendance to authenticated;

-- The alert sender runs as the service role.
grant select on public.attendance to service_role;
alter table public.alert_prefs add column if not exists attendance boolean not null default true;

commit;
