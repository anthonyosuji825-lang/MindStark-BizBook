-- BizBook: phone alerts for new notes, replies and cancelled sales, and each person's choice of alerts. Run last. All or nothing.
begin;

-- Which alerts were already sent, so none goes out twice. Only the server uses this.
create table public.alerts_sent (
  kind    text not null,
  ref     text not null,
  sent_at timestamptz not null default now(),
  primary key (kind, ref)
);
alter table public.alerts_sent enable row level security;
revoke all on public.alerts_sent from anon, authenticated;

-- What each person wants to be alerted about. No row means everything is on.
create table public.alert_prefs (
  user_id    uuid primary key default auth.uid() references auth.users(id) on delete cascade,
  notes      boolean not null default true,
  replies    boolean not null default true,
  cancelled  boolean not null default true,
  schedule   boolean not null default true,
  updated_at timestamptz not null default now()
);
alter table public.alert_prefs enable row level security;
create policy alert_prefs_own on public.alert_prefs for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
revoke all on public.alert_prefs from anon, authenticated;
grant select, insert, update on public.alert_prefs to authenticated;

-- The sender runs as the service role, which newer projects do not give table access by default.
grant select on public.alert_prefs, public.notes, public.note_events, public.sales to service_role;
grant select, insert, delete on public.alerts_sent to service_role;

commit;
