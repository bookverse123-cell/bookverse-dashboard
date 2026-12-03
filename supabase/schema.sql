-- ============================================================================
-- BOOKVERSE — Library + Coworking Management Dashboard
-- Core database schema for Supabase (Postgres)
-- ============================================================================
-- Run this once in the Supabase SQL editor (Project > SQL Editor > New query)
-- ============================================================================

create extension if not exists "uuid-ossp";

-- ----------------------------------------------------------------------------
-- SEATS
-- One row per physical seat, in either the library or the premium lounge.
-- pos_x / pos_y are percentages (0-100) used to place the seat on the SVG
-- floor plan in the dashboard.
-- ----------------------------------------------------------------------------
create table if not exists seats (
  id uuid primary key default uuid_generate_v4(),
  seat_code text not null unique,         -- e.g. "L-001", "P-04"
  zone text not null check (zone in ('library', 'lounge')),
  pos_x numeric not null,                 -- 0-100, % from left of floor plan
  pos_y numeric not null,                 -- 0-100, % from top of floor plan
  is_active boolean not null default true, -- false = seat removed/under repair
  created_at timestamptz not null default now()
);

-- ----------------------------------------------------------------------------
-- MEMBERS
-- ----------------------------------------------------------------------------
create table if not exists members (
  id uuid primary key default uuid_generate_v4(),
  full_name text not null,
  phone text not null,                    -- include country code, e.g. +9198xxxxxxx
  email text,
  photo_url text,
  notes text,
  created_at timestamptz not null default now()
);

-- ----------------------------------------------------------------------------
-- MEMBERSHIP PLANS
-- Pricing per zone and duration. Seed with your real prices after setup.
-- ----------------------------------------------------------------------------
create table if not exists membership_plans (
  id uuid primary key default uuid_generate_v4(),
  zone text not null check (zone in ('library', 'lounge')),
  duration_months integer not null check (duration_months in (1, 3, 6)),
  price numeric(10, 2) not null,
  label text not null,                    -- e.g. "Library — 1 Month"
  is_active boolean not null default true,
  unique (zone, duration_months)
);

-- ----------------------------------------------------------------------------
-- MEMBERSHIPS
-- A membership ties a member to a seat for a plan period.
-- A member can have multiple memberships over time (history), but only one
-- active membership per seat at a time (enforced in app logic + partial index).
-- ----------------------------------------------------------------------------
create table if not exists memberships (
  id uuid primary key default uuid_generate_v4(),
  member_id uuid not null references members(id) on delete cascade,
  seat_id uuid references seats(id) on delete restrict,
  unassigned_location text not null default 'reading_commons' check (unassigned_location in ('reading_commons', 'nook')),
  plan_id uuid not null references membership_plans(id),
  start_date date not null,
  end_date date not null,
  batch text check (batch in ('24x7 Batch', 'Morning Batch', 'Evening Batch')),
  amount_paid numeric(10, 2) not null default 0,
  status text not null default 'active' check (status in ('active', 'expired', 'cancelled')),
  reminder_sent_at timestamptz,           -- last time an expiry reminder was sent
  created_at timestamptz not null default now()
);

alter table memberships
  add column if not exists batch text;

alter table memberships
  add column if not exists unassigned_location text not null default 'reading_commons';

update memberships
set unassigned_location = 'reading_commons'
where seat_id is null and (unassigned_location is null or unassigned_location not in ('reading_commons', 'nook'));

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'memberships_unassigned_location_allowed'
  ) then
    alter table memberships
      add constraint memberships_unassigned_location_allowed
      check (unassigned_location in ('reading_commons', 'nook'));
  end if;
end $$;

create index if not exists idx_memberships_seat on memberships(seat_id);
create index if not exists idx_memberships_member on memberships(member_id);
create index if not exists idx_memberships_status_end on memberships(status, end_date);

-- Only one ACTIVE membership per seat at a time
create unique index if not exists uniq_active_seat
  on memberships(seat_id)
  where (status = 'active' and seat_id is not null);

-- ----------------------------------------------------------------------------
-- PAYMENTS
-- Individual payment records (a membership may be paid in installments).
-- ----------------------------------------------------------------------------
create table if not exists payments (
  id uuid primary key default uuid_generate_v4(),
  membership_id uuid not null references memberships(id) on delete cascade,
  amount numeric(10, 2) not null,
  payment_date date not null default current_date,
  method text not null default 'cash' check (method in ('cash', 'upi', 'upi_cash', 'card', 'bank_transfer', 'other')),
  cash_amount numeric(10, 2),
  upi_amount numeric(10, 2),
  check (
    (method = 'upi_cash' and cash_amount is not null and upi_amount is not null and cash_amount > 0 and upi_amount > 0 and (cash_amount + upi_amount = amount))
    or
    (method <> 'upi_cash' and cash_amount is null and upi_amount is null)
  ),
  notes text,
  created_at timestamptz not null default now()
);

create index if not exists idx_payments_date on payments(payment_date);

-- ----------------------------------------------------------------------------
-- CAFETERIA EXPENSES
-- ----------------------------------------------------------------------------
create table if not exists cafeteria_expenses (
  id uuid primary key default uuid_generate_v4(),
  category text not null,                 -- e.g. "Groceries", "Snacks", "Utilities"
  description text,
  amount numeric(10, 2) not null,
  payment_method text not null default 'upi' check (payment_method in ('cash', 'upi', 'cash_upi')),
  cash_amount numeric(10, 2),
  upi_amount numeric(10, 2),
  check (
    (payment_method = 'cash_upi' and cash_amount is not null and upi_amount is not null and cash_amount > 0 and upi_amount > 0 and (cash_amount + upi_amount = amount))
    or
    (payment_method <> 'cash_upi' and cash_amount is null and upi_amount is null)
  ),
  expense_date date not null default current_date,
  created_at timestamptz not null default now()
);

create index if not exists idx_cafeteria_expenses_date on cafeteria_expenses(expense_date);

alter table cafeteria_expenses
  add column if not exists payment_method text not null default 'upi';

alter table cafeteria_expenses
  add column if not exists cash_amount numeric(10, 2);

alter table cafeteria_expenses
  add column if not exists upi_amount numeric(10, 2);

update cafeteria_expenses
set payment_method = 'upi'
where payment_method is null;

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'cafeteria_expenses_payment_method_allowed'
  ) then
    alter table cafeteria_expenses
      add constraint cafeteria_expenses_payment_method_allowed
      check (payment_method in ('cash', 'upi', 'cash_upi'));
  end if;
end $$;

-- ----------------------------------------------------------------------------
-- CAFETERIA REVENUE (optional — track café sales separately from memberships)
-- ----------------------------------------------------------------------------
create table if not exists cafeteria_sales (
  id uuid primary key default uuid_generate_v4(),
  description text,
  amount numeric(10, 2) not null,
  payment_method text not null default 'upi' check (payment_method in ('cash', 'upi', 'cash_upi')),
  cash_amount numeric(10, 2),
  upi_amount numeric(10, 2),
  check (
    (payment_method = 'cash_upi' and cash_amount is not null and upi_amount is not null and cash_amount > 0 and upi_amount > 0 and (cash_amount + upi_amount = amount))
    or
    (payment_method <> 'cash_upi' and cash_amount is null and upi_amount is null)
  ),
  sale_date date not null default current_date,
  created_at timestamptz not null default now()
);

create index if not exists idx_cafeteria_sales_date on cafeteria_sales(sale_date);

alter table cafeteria_sales
  add column if not exists payment_method text not null default 'upi';

alter table cafeteria_sales
  add column if not exists cash_amount numeric(10, 2);

alter table cafeteria_sales
  add column if not exists upi_amount numeric(10, 2);

update cafeteria_sales
set payment_method = 'upi'
where payment_method is null;

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'cafeteria_sales_payment_method_allowed'
  ) then
    alter table cafeteria_sales
      add constraint cafeteria_sales_payment_method_allowed
      check (payment_method in ('cash', 'upi', 'cash_upi'));
  end if;
end $$;

-- ----------------------------------------------------------------------------
-- INVESTMENTS / CAPITAL EXPENDITURE
-- One-off or recurring investments into the business (furniture, equipment, etc.)
-- ----------------------------------------------------------------------------
create table if not exists investments (
  id uuid primary key default uuid_generate_v4(),
  title text not null,
  category text not null default 'general',
  amount numeric(10, 2) not null,
  payment_method text not null default 'cash' check (payment_method in ('cash', 'upi', 'cash_upi')),
  cash_amount numeric(10, 2),
  upi_amount numeric(10, 2),
  check (
    (payment_method = 'cash_upi' and cash_amount is not null and upi_amount is not null and cash_amount > 0 and upi_amount > 0 and (cash_amount + upi_amount = amount))
    or
    (payment_method <> 'cash_upi' and cash_amount is null and upi_amount is null)
  ),
  investment_date date not null default current_date,
  notes text,
  created_at timestamptz not null default now()
);

create index if not exists idx_investments_date on investments(investment_date);

-- ----------------------------------------------------------------------------
-- NOTIFICATIONS LOG
-- Records every WhatsApp/email reminder sent (to members or to the admin).
-- ----------------------------------------------------------------------------
create table if not exists notifications_log (
  id uuid primary key default uuid_generate_v4(),
  membership_id uuid references memberships(id) on delete set null,
  member_id uuid references members(id) on delete set null,
  channel text not null check (channel in ('whatsapp', 'email', 'admin_whatsapp')),
  message text not null,
  status text not null default 'sent' check (status in ('sent', 'failed')),
  error text,
  sent_at timestamptz not null default now()
);

-- ----------------------------------------------------------------------------
-- DAILY PASSES
-- Walk-in visitors who pay ₹200 for a single day (no seat assigned).
-- ----------------------------------------------------------------------------
create table if not exists daily_passes (
  id uuid primary key default uuid_generate_v4(),
  full_name text not null,
  phone text not null,
  date date not null default current_date,
  amount numeric(10, 2) not null default 200,
  payment_method text not null default 'upi' check (payment_method in ('cash', 'upi', 'cash_upi')),
  cash_amount numeric(10, 2),
  upi_amount numeric(10, 2),
  created_at timestamptz not null default now()
);

update daily_passes
set payment_method = 'upi'
where payment_method is null;

create index if not exists idx_daily_passes_date on daily_passes(date);

-- ----------------------------------------------------------------------------
-- LOCKERS
-- Fixed lockers that can be allocated to members.
-- ----------------------------------------------------------------------------
create table if not exists lockers (
  id uuid primary key default uuid_generate_v4(),
  locker_code text not null unique,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

-- Seed 27 lockers (LK-01 to LK-27)
insert into lockers (locker_code)
select format('LK-%s', lpad(gs::text, 2, '0'))
from generate_series(1, 27) as gs
on conflict (locker_code) do nothing;

create table if not exists locker_allocations (
  id uuid primary key default uuid_generate_v4(),
  locker_id uuid not null references lockers(id) on delete cascade,
  member_id uuid not null references members(id) on delete cascade,
  assigned_at date not null default current_date,
  duration_months integer default 1 check (duration_months in (1, 3) or duration_months is null),
  valid_till date not null default (current_date + interval '1 month')::date,
  price numeric(10, 2) not null default 0,
  payment_method text not null default 'cash' check (payment_method in ('cash', 'upi', 'cash_upi')),
  cash_amount numeric(10, 2),
  upi_amount numeric(10, 2),
  released_at date,
  status text not null default 'active' check (status in ('active', 'released')),
  notes text,
  created_at timestamptz not null default now(),
  check ((status = 'active' and released_at is null) or (status = 'released')),
  check (
    (payment_method = 'cash_upi' and cash_amount is not null and upi_amount is not null and cash_amount > 0 and upi_amount > 0 and (cash_amount + upi_amount = price))
    or
    (payment_method <> 'cash_upi' and cash_amount is null and upi_amount is null)
  ),
  check (valid_till >= assigned_at)
);

alter table locker_allocations
  add column if not exists price numeric(10, 2) not null default 0;

alter table locker_allocations
  add column if not exists payment_method text not null default 'cash';

alter table locker_allocations
  add column if not exists duration_months integer default 1;

alter table locker_allocations
  alter column duration_months drop not null;

alter table locker_allocations
  add column if not exists valid_till date not null default (current_date + interval '1 month')::date;

alter table locker_allocations
  add column if not exists cash_amount numeric(10, 2);

alter table locker_allocations
  add column if not exists upi_amount numeric(10, 2);

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'locker_allocations_payment_method_allowed'
  ) then
    alter table locker_allocations
      add constraint locker_allocations_payment_method_allowed
      check (payment_method in ('cash', 'upi', 'cash_upi'));
  end if;

  if not exists (
    select 1 from pg_constraint where conname = 'locker_allocations_split_amount_check'
  ) then
    alter table locker_allocations
      add constraint locker_allocations_split_amount_check
      check (
        (payment_method = 'cash_upi' and cash_amount is not null and upi_amount is not null and cash_amount > 0 and upi_amount > 0 and (cash_amount + upi_amount = price))
        or
        (payment_method <> 'cash_upi' and cash_amount is null and upi_amount is null)
      );
  end if;

  if not exists (
    select 1 from pg_constraint where conname = 'locker_allocations_duration_allowed'
  ) then
    alter table locker_allocations
      add constraint locker_allocations_duration_allowed
      check (duration_months in (1, 3) or duration_months is null);
  end if;

  if not exists (
    select 1 from pg_constraint where conname = 'locker_allocations_valid_till_after_assigned_at'
  ) then
    alter table locker_allocations
      add constraint locker_allocations_valid_till_after_assigned_at
      check (valid_till >= assigned_at);
  end if;
end $$;

create unique index if not exists uniq_active_locker_allocation
  on locker_allocations(locker_id)
  where (status = 'active');

create unique index if not exists uniq_active_member_locker
  on locker_allocations(member_id)
  where (status = 'active');

create index if not exists idx_locker_allocations_member on locker_allocations(member_id);
create index if not exists idx_locker_allocations_status on locker_allocations(status);

-- ============================================================================
-- VIEWS
-- ============================================================================

-- Current status of every seat: available / occupied, with member + membership info
create or replace view seat_status as
select
  s.id as seat_id,
  s.seat_code,
  s.zone,
  s.pos_x,
  s.pos_y,
  s.is_active,
  m.id as membership_id,
  m.start_date,
  m.end_date,
  m.status as membership_status,
  mem.id as member_id,
  mem.full_name,
  mem.phone,
  mem.photo_url,
  case
    when m.id is not null and m.status = 'active' and m.end_date >= current_date then 'occupied'
    when m.id is not null and m.status = 'active' and m.end_date < current_date then 'expired'
    else 'available'
  end as occupancy_status,
  (m.end_date - current_date) as days_until_expiry
from seats s
left join memberships m on m.seat_id = s.id and m.status = 'active'
left join members mem on mem.id = m.member_id;

-- Monthly revenue (from membership payments + cafeteria sales)
create or replace view monthly_revenue as
select
  date_trunc('month', payment_date)::date as month,
  'membership' as source,
  sum(amount) as total
from payments
group by 1
union all
select
  date_trunc('month', sale_date)::date as month,
  'cafeteria' as source,
  sum(amount) as total
from cafeteria_sales
group by 1;

-- Monthly expenses (cafeteria expenses + investments)
create or replace view monthly_expenses as
select
  date_trunc('month', expense_date)::date as month,
  'cafeteria' as source,
  sum(amount) as total
from cafeteria_expenses
group by 1
union all
select
  date_trunc('month', investment_date)::date as month,
  'investment' as source,
  sum(amount) as total
from investments
group by 1;

-- Memberships expiring within the next N days (used by the reminder function)
create or replace view expiring_memberships as
select
  m.id as membership_id,
  m.end_date,
  m.reminder_sent_at,
  mem.id as member_id,
  mem.full_name,
  mem.phone,
  coalesce(s.seat_code, 'Unassigned') as seat_code,
  s.zone,
  (m.end_date - current_date) as days_left
from memberships m
join members mem on mem.id = m.member_id
left join seats s on s.id = m.seat_id
where m.status = 'active'
  and m.end_date >= current_date
  and m.end_date <= current_date + interval '3 days';

create or replace view locker_status as
select
  l.id as locker_id,
  l.locker_code,
  l.is_active,
  la.id as allocation_id,
  la.member_id,
  m.full_name,
  m.phone,
  la.assigned_at,
  la.duration_months,
  la.valid_till,
  la.payment_method,
  la.cash_amount,
  la.upi_amount,
  la.price,
  la.notes,
  la.status as allocation_status
from lockers l
left join locker_allocations la on la.locker_id = l.id and la.status = 'active'
left join members m on m.id = la.member_id;

-- ============================================================================
-- FUNCTION + TRIGGER: auto-expire memberships whose end_date has passed
-- ============================================================================
create or replace function expire_old_memberships()
returns void as $$
begin
  update memberships
  set status = 'expired'
  where status = 'active'
    and end_date < current_date;
end;
$$ language plpgsql;

-- ============================================================================
-- ROW LEVEL SECURITY
-- This is a single-admin dashboard: any authenticated user (the admin) has
-- full access. Anonymous access is blocked entirely.
-- ============================================================================
alter table seats enable row level security;
alter table members enable row level security;
alter table membership_plans enable row level security;
alter table memberships enable row level security;
alter table payments enable row level security;
alter table cafeteria_expenses enable row level security;
alter table cafeteria_sales enable row level security;
alter table investments enable row level security;
alter table notifications_log enable row level security;
alter table lockers enable row level security;
alter table locker_allocations enable row level security;

create policy "authenticated full access" on seats for all
  using (auth.role() = 'authenticated') with check (auth.role() = 'authenticated');
create policy "authenticated full access" on members for all
  using (auth.role() = 'authenticated') with check (auth.role() = 'authenticated');
create policy "authenticated full access" on membership_plans for all
  using (auth.role() = 'authenticated') with check (auth.role() = 'authenticated');
create policy "authenticated full access" on memberships for all
  using (auth.role() = 'authenticated') with check (auth.role() = 'authenticated');
create policy "authenticated full access" on payments for all
  using (auth.role() = 'authenticated') with check (auth.role() = 'authenticated');
create policy "authenticated full access" on cafeteria_expenses for all
  using (auth.role() = 'authenticated') with check (auth.role() = 'authenticated');
create policy "authenticated full access" on cafeteria_sales for all
  using (auth.role() = 'authenticated') with check (auth.role() = 'authenticated');
create policy "authenticated full access" on investments for all
  using (auth.role() = 'authenticated') with check (auth.role() = 'authenticated');
create policy "authenticated full access" on notifications_log for all
  using (auth.role() = 'authenticated') with check (auth.role() = 'authenticated');
create policy "authenticated full access" on lockers for all
  using (auth.role() = 'authenticated') with check (auth.role() = 'authenticated');
create policy "authenticated full access" on locker_allocations for all
  using (auth.role() = 'authenticated') with check (auth.role() = 'authenticated');

alter table daily_passes enable row level security;

create policy "authenticated full access" on daily_passes for all
  using (auth.role() = 'authenticated') with check (auth.role() = 'authenticated');

-- ============================================================================
-- PAUSE / RESUME MEMBERSHIP
-- ============================================================================

alter table memberships add column if not exists paused_at date;
alter table memberships add column if not exists total_paused_days int not null default 0;

-- Extend status to allow 'paused'
alter table memberships drop constraint if exists memberships_status_check;
alter table memberships add constraint memberships_status_check
  check (status in ('active', 'expired', 'cancelled', 'paused'));

-- Audit log for pause / resume events
create table if not exists membership_events (
  id uuid primary key default uuid_generate_v4(),
  membership_id uuid not null references memberships(id) on delete cascade,
  event_type text not null check (event_type in ('paused', 'resumed')),
  event_date date not null default current_date,
  note text,
  created_at timestamptz not null default now()
);

create index if not exists idx_membership_events_membership on membership_events(membership_id);

alter table membership_events enable row level security;

create policy "authenticated full access" on membership_events for all
  using (auth.role() = 'authenticated') with check (auth.role() = 'authenticated');

-- Expand membership_events event_type to include batch_changed
do $$
begin
  begin
    alter table membership_events drop constraint membership_events_event_type_check;
  exception when undefined_object then null;
  end;
  begin
    alter table membership_events
      add constraint membership_events_event_type_check
      check (event_type in ('paused', 'resumed', 'batch_changed'));
  exception when duplicate_object then null;
  end;
end $$;
