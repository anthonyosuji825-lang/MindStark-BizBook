-- BizBook: a shared schedule (owner and managers add, everyone sees) and phone alerts. Run last. All or nothing.
begin;

-- Is the signed-in person the owner or a manager of this business?
create or replace function private.can_schedule(b uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(private.my_role(b) in ('owner', 'manager'), false);
$$;
revoke all on function private.can_schedule(uuid) from public, anon;
grant execute on function private.can_schedule(uuid) to authenticated;

create table public.schedule_items (
  id            uuid primary key,
  business_id   uuid not null references public.businesses(id),
  title         text not null check (char_length(btrim(title)) between 2 and 120),
  details       text check (details is null or char_length(details) <= 1000),
  kind          text not null default 'other' check (kind in ('meeting','delivery','payment','other')),
  starts_at     timestamptz not null,
  -- minutes before it starts to send a reminder: 0 = when it starts
  remind_before int[] not null default '{0}' check (remind_before <@ array[0, 60, 1440, 2880]),
  done          boolean not null default false,
  created_by    uuid default auth.uid(),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  deleted_at    timestamptz,
  device_id     text,
  synced_at     timestamptz not null default now()
);
alter table public.schedule_items enable row level security;
create policy schedule_items_select on public.schedule_items for select to authenticated using (private.is_member(business_id));
create policy schedule_items_insert on public.schedule_items for insert to authenticated with check (private.can_schedule(business_id));
create policy schedule_items_update on public.schedule_items for update to authenticated
  using (private.can_schedule(business_id)) with check (private.can_schedule(business_id));
create trigger schedule_items_creator before insert on public.schedule_items for each row execute function private.stamp_creator();
create trigger schedule_items_synced before insert or update on public.schedule_items for each row execute function public.set_synced_at();
create index schedule_items_pull_idx on public.schedule_items (business_id, synced_at);
create index schedule_items_start_idx on public.schedule_items (starts_at) where deleted_at is null and not done;
revoke all on public.schedule_items from anon, authenticated;
grant select, insert, update on public.schedule_items to authenticated;

-- One row per phone or browser that agreed to get alerts.
create table public.push_subscriptions (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null default auth.uid() references auth.users(id) on delete cascade,
  endpoint     text not null unique,
  p256dh       text not null,
  auth         text not null,
  created_at   timestamptz not null default now(),
  last_seen_at timestamptz not null default now()
);
alter table public.push_subscriptions enable row level security;
create policy push_subscriptions_own on public.push_subscriptions for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
revoke all on public.push_subscriptions from anon, authenticated;
grant select, insert, update, delete on public.push_subscriptions to authenticated;

-- Which reminders were already sent, so none goes out twice. Only the server uses this.
create table public.reminders_sent (
  item_id        uuid not null references public.schedule_items(id) on delete cascade,
  minutes_before int not null,
  sent_at        timestamptz not null default now(),
  primary key (item_id, minutes_before)
);
alter table public.reminders_sent enable row level security;
revoke all on public.reminders_sent from anon, authenticated;

-- The phone-alert sender runs as the service role. Newer Supabase projects do not give it table access by default.
grant select on public.schedule_items, public.members to service_role;
grant select, insert on public.reminders_sent to service_role;
grant select, delete on public.push_subscriptions to service_role;

commit;
