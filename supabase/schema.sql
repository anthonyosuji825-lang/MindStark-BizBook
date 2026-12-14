-- =====================================================================
-- BizBook schema v0.1  (Supabase / Postgres 15+)
-- One engine for product, service and job businesses.
-- Rules:
--   * All money is bigint kobo. Never floats.
--   * Every row has a client-made UUID, so offline records never collide.
--   * Money tables are APPEND-ONLY. Corrections are new rows with
--     negated amounts and reverses_id pointing at the original row.
--   * Balances, stock and profit are computed from the ledger, never stored.
--   * synced_at is set by the SERVER on every write. Clients pull
--     "everything with synced_at > my last cursor", so clock skew on
--     phones can never hide a change.
-- =====================================================================

-- ---------- helpers ---------------------------------------------------

-- Not exposed through the Data API (only 'public' is). Holds security helpers.
create schema if not exists private;

create or replace function public.set_synced_at() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.synced_at := now();
  return new;
end $$;

create or replace function public.block_ledger_changes() returns trigger
language plpgsql set search_path = '' as $$
begin
  raise exception 'Ledger table % is append-only. Record a reversal instead.', tg_table_name;
end $$;

-- ---------- core: businesses and members --------------------------------

create table public.businesses (
  id            uuid primary key,
  name          text not null,
  business_type text not null,                 -- primary template key, e.g. 'provision_store'
  template_keys text[] not null default '{}',  -- a shop may enable more than one template
  phone         text,
  address       text,
  currency      text not null default 'NGN',
  language      text not null default 'en',
  created_by    uuid not null default auth.uid(),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  deleted_at    timestamptz,
  device_id     text,
  synced_at     timestamptz not null default now()
);

create table public.members (
  id           uuid primary key,
  business_id  uuid not null references public.businesses(id),
  user_id      uuid not null references auth.users(id),
  role         text not null check (role in ('owner','staff')),
  display_name text,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  deleted_at   timestamptz,
  device_id    text,
  synced_at    timestamptz not null default now(),
  unique (business_id, user_id)
);

create or replace function private.is_member(b uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.members m
    where m.business_id = b and m.user_id = (select auth.uid()) and m.deleted_at is null
  );
$$;

create or replace function private.is_owner(b uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.members m
    where m.business_id = b and m.user_id = (select auth.uid())
      and m.role = 'owner' and m.deleted_at is null
  );
$$;

revoke all on function private.is_member(uuid) from public, anon;
revoke all on function private.is_owner(uuid) from public, anon;
grant usage on schema private to authenticated;
grant execute on function private.is_member(uuid) to authenticated;
grant execute on function private.is_owner(uuid) to authenticated;

-- Templates are global reference data (also bundled in the app for offline use).
create table public.templates (
  key         text primary key,
  name        text not null,
  version     int not null default 1,
  definition  jsonb not null,    -- fields, labels, units, categories, home widgets
  updated_at  timestamptz not null default now()
);

-- ---------- people ------------------------------------------------------

create table public.customers (
  id                uuid primary key,
  business_id       uuid not null references public.businesses(id),
  name              text not null,
  phone             text,
  notes             text,
  credit_limit_kobo bigint check (credit_limit_kobo is null or credit_limit_kobo >= 0),
  created_by        uuid default auth.uid(),
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  deleted_at        timestamptz,
  device_id         text,
  synced_at         timestamptz not null default now()
);

-- Staff who earn commission or are named on a sale. They do not need a login.
create table public.staff (
  id             uuid primary key,
  business_id    uuid not null references public.businesses(id),
  name           text not null,
  role           text,                          -- barber, stylist, tailor, attendant
  commission_bps int check (commission_bps is null or commission_bps between 0 and 10000),
  active         boolean not null default true,
  created_by     uuid default auth.uid(),
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  deleted_at     timestamptz,
  device_id      text,
  synced_at      timestamptz not null default now()
);

-- ---------- catalogue: products AND services in one table ---------------

create table public.items (
  id               uuid primary key,
  business_id      uuid not null references public.businesses(id),
  kind             text not null default 'product' check (kind in ('product','service')),
  name             text not null,
  category         text,
  base_unit        text not null default 'piece',
  sell_price_kobo  bigint not null default 0 check (sell_price_kobo >= 0),
  -- Products: weighted-average cost per BASE unit (cache; rebuildable from purchases).
  -- Services: cost of supplies used per service (set 0 if none).
  -- NULL means "not entered yet" and makes the P&L say "estimated".
  cost_price_kobo  bigint check (cost_price_kobo is null or cost_price_kobo >= 0),
  tracks_stock     boolean not null default true,   -- false for services
  reorder_level    numeric(14,3),
  attrs            jsonb not null default '{}',     -- template fields: size, colour, serial, warranty, expiry...
  created_by       uuid default auth.uid(),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  deleted_at       timestamptz,
  device_id        text,
  synced_at        timestamptz not null default now()
);

create table public.item_units (
  id              uuid primary key,
  business_id     uuid not null references public.businesses(id),
  item_id         uuid not null references public.items(id),
  unit_name       text not null,                    -- carton, pack, bag, piece
  factor_to_base  numeric(14,4) not null check (factor_to_base > 0),  -- 1 carton = 24 pieces -> 24
  sell_price_kobo bigint check (sell_price_kobo is null or sell_price_kobo >= 0),
  created_by      uuid default auth.uid(),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  deleted_at      timestamptz,
  device_id       text,
  synced_at       timestamptz not null default now(),
  unique (item_id, unit_name)
);

-- ---------- sales ledger (append-only) ----------------------------------
-- A sale holds the total. Money received is ALWAYS a row in payments
-- (linked by sale_id), including cash paid at the till. Credit = no payment.

create table public.sales (
  id           uuid primary key,
  business_id  uuid not null references public.businesses(id),
  customer_id  uuid references public.customers(id),   -- null for walk-in
  total_kobo   bigint not null,                        -- negative on a reversal
  occurred_on  date not null,                          -- business-local date, used for reports
  reverses_id  uuid references public.sales(id),
  note         text,
  created_by   uuid default auth.uid(),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  deleted_at   timestamptz,
  device_id    text,
  synced_at    timestamptz not null default now()
);

create table public.sale_lines (
  id               uuid primary key,
  business_id      uuid not null references public.businesses(id),
  sale_id          uuid not null references public.sales(id),
  item_id          uuid not null references public.items(id),
  unit_name        text not null,
  quantity         numeric(14,3) not null,             -- negative on a reversal
  unit_price_kobo  bigint not null,
  unit_cost_kobo   bigint,                             -- cost PER SOLD UNIT at time of sale; null = unknown
  line_total_kobo  bigint not null,
  staff_id         uuid references public.staff(id),
  commission_kobo  bigint not null default 0,          -- snapshot; counted as an expense in the P&L
  created_by       uuid default auth.uid(),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  deleted_at       timestamptz,
  device_id        text,
  synced_at        timestamptz not null default now()
);

create table public.payments (
  id           uuid primary key,
  business_id  uuid not null references public.businesses(id),
  customer_id  uuid references public.customers(id),
  sale_id      uuid references public.sales(id),       -- null = standalone debt payment
  amount_kobo  bigint not null,                        -- negative on a reversal
  method       text not null check (method in ('cash','transfer','pos')),
  occurred_on  date not null,
  reverses_id  uuid references public.payments(id),
  note         text,
  created_by   uuid default auth.uid(),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  deleted_at   timestamptz,
  device_id    text,
  synced_at    timestamptz not null default now()
);

-- ---------- jobs (tailor, laundry, bookings) -----------------------------
-- Jobs carry status and dates only. Money lives in the ledger: the job points
-- at its sale (total) and its payments (deposit, balance). Jobs are mutable.

create table public.jobs (
  id            uuid primary key,
  business_id   uuid not null references public.businesses(id),
  customer_id   uuid references public.customers(id),
  sale_id       uuid references public.sales(id),
  job_type      text not null check (job_type in ('tailoring','laundry','booking','other')),
  status        text not null default 'received',      -- template defines the allowed flow
  ticket_no     text,
  description   text,
  details       jsonb not null default '{}',           -- measurements, style notes, items counted
  scheduled_at  timestamptz,                           -- appointments (makeup, braiding)
  due_on        date,
  collected_at  timestamptz,
  created_by    uuid default auth.uid(),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  deleted_at    timestamptz,
  device_id     text,
  synced_at     timestamptz not null default now()
);

-- ---------- stock and purchases (append-only) ----------------------------

create table public.purchases (
  id              uuid primary key,
  business_id     uuid not null references public.businesses(id),
  item_id         uuid not null references public.items(id),
  supplier        text,
  unit_name       text not null,
  quantity        numeric(14,3) not null,
  unit_cost_kobo  bigint not null,
  total_kobo      bigint not null,
  occurred_on     date not null,
  method          text check (method in ('cash','transfer','pos','credit')),
  reverses_id     uuid references public.purchases(id),
  created_by      uuid default auth.uid(),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  deleted_at      timestamptz,
  device_id       text,
  synced_at       timestamptz not null default now()
);

-- change_qty is in BASE units. Stock on hand = sum(change_qty).
create table public.stock_movements (
  id              uuid primary key,
  business_id     uuid not null references public.businesses(id),
  item_id         uuid not null references public.items(id),
  change_qty      numeric(14,3) not null,
  reason          text not null check (reason in
                    ('opening','purchase','sale','return','adjustment','write_off')),
  unit_cost_kobo  bigint,                              -- cost per base unit; values write-offs
  reference_id    uuid,                                -- sale_line / purchase that caused it
  occurred_on     date not null,
  note            text,
  created_by      uuid default auth.uid(),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  deleted_at      timestamptz,
  device_id       text,
  synced_at       timestamptz not null default now()
);

-- ---------- expenses, drawings, bad debts (append-only) -------------------

create table public.expenses (
  id           uuid primary key,
  business_id  uuid not null references public.businesses(id),
  category     text not null,                          -- starter list comes from the template
  amount_kobo  bigint not null,                        -- negative on a reversal
  occurred_on  date not null,
  method       text check (method in ('cash','transfer','pos')),
  reverses_id  uuid references public.expenses(id),
  note         text,
  created_by   uuid default auth.uid(),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  deleted_at   timestamptz,
  device_id    text,
  synced_at    timestamptz not null default now()
);

-- Cash or goods the owner took for personal use. NOT part of profit.
create table public.owner_drawings (
  id           uuid primary key,
  business_id  uuid not null references public.businesses(id),
  amount_kobo  bigint not null,
  occurred_on  date not null,
  note         text,
  created_by   uuid default auth.uid(),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  deleted_at   timestamptz,
  device_id    text,
  synced_at    timestamptz not null default now()
);

create table public.debt_write_offs (
  id           uuid primary key,
  business_id  uuid not null references public.businesses(id),
  customer_id  uuid not null references public.customers(id),
  amount_kobo  bigint not null,
  occurred_on  date not null,
  reason       text,
  created_by   uuid default auth.uid(),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  deleted_at   timestamptz,
  device_id    text,
  synced_at    timestamptz not null default now()
);

-- ---------- misc -------------------------------------------------------------

create table public.reminders_log (
  id           uuid primary key,
  business_id  uuid not null references public.businesses(id),
  customer_id  uuid not null references public.customers(id),
  channel      text not null default 'whatsapp',
  message      text,
  sent_at      timestamptz not null default now(),
  created_by   uuid default auth.uid(),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  deleted_at   timestamptz,
  device_id    text,
  synced_at    timestamptz not null default now()
);

-- Written only by the server (payment webhook or admin). Clients can read.
create table public.subscriptions (
  id           uuid primary key default gen_random_uuid(),
  business_id  uuid not null references public.businesses(id),
  plan         text not null,
  status       text not null,
  valid_until  date,
  payment_ref  text,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  deleted_at   timestamptz,
  device_id    text,
  synced_at    timestamptz not null default now()
);

-- ---------- row-level security + triggers + pull indexes ----------------------

-- businesses
alter table public.businesses enable row level security;
create policy businesses_select on public.businesses for select to authenticated
  using ((select private.is_member(id)) or created_by = (select auth.uid()));
create policy businesses_insert on public.businesses for insert to authenticated
  with check (created_by = (select auth.uid()));
create policy businesses_update on public.businesses for update to authenticated
  using ((select private.is_owner(id))) with check ((select private.is_owner(id)));
create trigger businesses_synced before insert or update on public.businesses
  for each row execute function public.set_synced_at();
create index businesses_pull_idx on public.businesses (synced_at);

-- members: the creator may add themselves as the first owner; owners add others.
alter table public.members enable row level security;
create policy members_select on public.members for select to authenticated
  using (user_id = (select auth.uid()) or (select private.is_member(business_id)));
create policy members_insert on public.members for insert to authenticated
  with check (
    (select private.is_owner(business_id))
    or (user_id = (select auth.uid()) and exists (
          select 1 from public.businesses b
          where b.id = business_id and b.created_by = (select auth.uid())))
  );
create policy members_update on public.members for update to authenticated
  using ((select private.is_owner(business_id))) with check ((select private.is_owner(business_id)));
create trigger members_synced before insert or update on public.members
  for each row execute function public.set_synced_at();
create index members_pull_idx on public.members (business_id, synced_at);

-- templates: readable by any signed-in user
alter table public.templates enable row level security;
create policy templates_select on public.templates for select to authenticated using (true);

-- subscriptions: read only
alter table public.subscriptions enable row level security;
create policy subscriptions_select on public.subscriptions for select to authenticated
  using ((select private.is_member(business_id)));
create index subscriptions_pull_idx on public.subscriptions (business_id, synced_at);

-- everything else: members of the business can read, insert and update. No hard deletes.
do $$
declare t text;
begin
  foreach t in array array[
    'customers','staff','items','item_units','sales','sale_lines','jobs','payments',
    'purchases','stock_movements','expenses','owner_drawings','debt_write_offs','reminders_log'
  ] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy %I on public.%I for select to authenticated using ((select private.is_member(business_id)))', t||'_select', t);
    execute format('create policy %I on public.%I for insert to authenticated with check ((select private.is_member(business_id)))', t||'_insert', t);
    execute format('create policy %I on public.%I for update to authenticated using ((select private.is_member(business_id))) with check ((select private.is_member(business_id)))', t||'_update', t);
    execute format('create trigger %I before insert or update on public.%I for each row execute function public.set_synced_at()', t||'_synced', t);
    execute format('create index %I on public.%I (business_id, synced_at)', t||'_pull_idx', t);
  end loop;

  -- Append-only money tables: block UPDATE and DELETE outright.
  foreach t in array array[
    'sales','sale_lines','payments','purchases','stock_movements',
    'expenses','owner_drawings','debt_write_offs'
  ] loop
    execute format('create trigger %I before update or delete on public.%I for each row execute function public.block_ledger_changes()', t||'_append_only', t);
  end loop;
end $$;

-- Useful lookups
create index sale_lines_sale_idx    on public.sale_lines (sale_id);
create index sales_report_idx       on public.sales (business_id, occurred_on);
create index payments_report_idx    on public.payments (business_id, occurred_on);
create index expenses_report_idx    on public.expenses (business_id, occurred_on);
create index stock_item_idx         on public.stock_movements (item_id);
create index payments_customer_idx  on public.payments (customer_id);
create index sales_customer_idx     on public.sales (customer_id);
create index sale_lines_item_idx    on public.sale_lines (item_id);
create index sale_lines_staff_idx   on public.sale_lines (staff_id);
create index payments_sale_idx      on public.payments (sale_id);
create index jobs_customer_idx      on public.jobs (customer_id);
create index jobs_sale_idx          on public.jobs (sale_id);
create index purchases_item_idx     on public.purchases (item_id);
create index writeoffs_customer_idx on public.debt_write_offs (customer_id);
create index reminders_customer_idx on public.reminders_log (customer_id);
create index members_user_idx       on public.members (user_id);

-- ---------- derived values (views run with the caller's RLS) -------------------

create view public.customer_balances with (security_invoker = true) as
select
  c.business_id,
  c.id   as customer_id,
  c.name,
  coalesce((select sum(s.total_kobo)  from public.sales s
             where s.customer_id = c.id and s.deleted_at is null), 0)
  - coalesce((select sum(p.amount_kobo) from public.payments p
             where p.customer_id = c.id and p.deleted_at is null), 0)
  - coalesce((select sum(w.amount_kobo) from public.debt_write_offs w
             where w.customer_id = c.id and w.deleted_at is null), 0)
  as balance_kobo
from public.customers c
where c.deleted_at is null;

create view public.item_stock with (security_invoker = true) as
select i.business_id, i.id as item_id, i.name,
       coalesce(sum(m.change_qty), 0) as on_hand,
       i.reorder_level,
       coalesce(sum(m.change_qty), 0) <= coalesce(i.reorder_level, -1) as is_low
from public.items i
left join public.stock_movements m on m.item_id = i.id and m.deleted_at is null
where i.deleted_at is null and i.tracks_stock
group by i.business_id, i.id, i.name, i.reorder_level;

-- ---------- profit and loss ------------------------------------------------------
-- net = sales - cost of goods - expenses - staff commission - stock write-offs - bad debts
-- Drawings are reported separately and never reduce profit.
-- is_estimate = true when any sold item had no cost price.
-- NOTE: if commission is counted here (from sale_lines), do not also record it as an expense.

create or replace function public.profit_and_loss(p_business uuid, p_from date, p_to date)
returns table (
  sales_kobo             bigint,
  cogs_kobo              bigint,
  gross_profit_kobo      bigint,
  expenses_kobo          bigint,
  commission_kobo        bigint,
  stock_loss_kobo        bigint,
  bad_debt_kobo          bigint,
  net_profit_kobo        bigint,
  drawings_kobo          bigint,
  cash_in_kobo           bigint,
  debts_collected_kobo   bigint,
  still_owed_kobo        bigint,
  is_estimate            boolean
)
language sql stable security invoker set search_path = '' as $$
  with
  s as (
    select coalesce(sum(total_kobo), 0)::bigint as v
    from public.sales
    where business_id = p_business and deleted_at is null
      and occurred_on between p_from and p_to
  ),
  l as (
    select coalesce(sum(round(sl.quantity * coalesce(sl.unit_cost_kobo, 0))), 0)::bigint as cogs,
           coalesce(sum(sl.commission_kobo), 0)::bigint as comm,
           coalesce(bool_or(sl.unit_cost_kobo is null), false) as missing
    from public.sale_lines sl
    join public.sales sa on sa.id = sl.sale_id
    where sl.business_id = p_business and sl.deleted_at is null and sa.deleted_at is null
      and sa.occurred_on between p_from and p_to
  ),
  e as (
    select coalesce(sum(amount_kobo), 0)::bigint as v
    from public.expenses
    where business_id = p_business and deleted_at is null
      and occurred_on between p_from and p_to
  ),
  w as (
    select coalesce(-sum(round(change_qty * coalesce(unit_cost_kobo, 0))), 0)::bigint as v
    from public.stock_movements
    where business_id = p_business and deleted_at is null and reason = 'write_off'
      and occurred_on between p_from and p_to
  ),
  b as (
    select coalesce(sum(amount_kobo), 0)::bigint as v
    from public.debt_write_offs
    where business_id = p_business and deleted_at is null
      and occurred_on between p_from and p_to
  ),
  d as (
    select coalesce(sum(amount_kobo), 0)::bigint as v
    from public.owner_drawings
    where business_id = p_business and deleted_at is null
      and occurred_on between p_from and p_to
  ),
  c as (
    select coalesce(sum(p.amount_kobo), 0)::bigint as cash_in,
           coalesce(sum(p.amount_kobo) filter (
             where sa.id is null or sa.occurred_on < p.occurred_on), 0)::bigint as collected
    from public.payments p
    left join public.sales sa on sa.id = p.sale_id
    where p.business_id = p_business and p.deleted_at is null
      and p.occurred_on between p_from and p_to
  ),
  o as (
    select coalesce(sum(balance_kobo), 0)::bigint as v
    from public.customer_balances
    where business_id = p_business and balance_kobo > 0
  )
  select s.v,
         l.cogs,
         s.v - l.cogs,
         e.v,
         l.comm,
         w.v,
         b.v,
         s.v - l.cogs - e.v - l.comm - w.v - b.v,
         d.v,
         c.cash_in,
         c.collected,
         o.v,
         l.missing
  from s, l, e, w, b, d, c, o;
$$;

-- ---------- API access (needed when "Grant API access to new tables automatically" is OFF) ----------
-- Only signed-in users get access. Anonymous visitors get nothing.
-- Row-level security above still decides WHICH rows each user can see.

grant usage on schema public to authenticated;

grant select, insert, update on
  public.businesses, public.members, public.customers, public.staff, public.items,
  public.item_units, public.sales, public.sale_lines, public.payments, public.jobs,
  public.purchases, public.stock_movements, public.expenses, public.owner_drawings,
  public.debt_write_offs, public.reminders_log
to authenticated;

grant select on public.templates, public.subscriptions to authenticated;
grant select on public.customer_balances, public.item_stock to authenticated;

revoke all on function public.profit_and_loss(uuid, date, date) from public, anon;
grant execute on function public.profit_and_loss(uuid, date, date) to authenticated;

-- Indexes for the reversal links (added after the first advisor check)
create index sales_reverses_idx     on public.sales (reverses_id)     where reverses_id is not null;
create index payments_reverses_idx  on public.payments (reverses_id)  where reverses_id is not null;
create index expenses_reverses_idx  on public.expenses (reverses_id)  where reverses_id is not null;
create index purchases_reverses_idx on public.purchases (reverses_id) where reverses_id is not null;

-- Supabase adds public.rls_auto_enable() when "Enable RLS on new tables automatically" is on.
-- It should not be callable from the API:
--   revoke execute on function public.rls_auto_enable() from public, anon, authenticated;
-- Business logo
alter table public.businesses add column if not exists logo text;
