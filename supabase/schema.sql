-- ============================================================================
-- BOOKVERSE — pending migrations (run these in Supabase SQL Editor)
-- ============================================================================

-- 1. Expand membership_events event_type to include batch_changed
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

-- 2. Nook access add-on (members can pay separately to also use the Nook)
create table if not exists nook_access (
  id uuid primary key default uuid_generate_v4(),
  membership_id uuid not null references memberships(id) on delete cascade,
  member_id uuid not null references members(id) on delete cascade,
  start_date date not null,
  end_date date not null,
  price integer not null default 0,
  payment_method text not null check (payment_method in ('cash', 'upi', 'cash_upi')),
  cash_amount integer,
  upi_amount integer,
  notes text,
  created_at timestamptz not null default now(),
  unique (membership_id)
);

create index if not exists idx_nook_access_member on nook_access(member_id);
create index if not exists idx_nook_access_membership on nook_access(membership_id);

alter table nook_access enable row level security;

do $$ begin
  create policy "authenticated full access" on nook_access for all
    using (auth.role() = 'authenticated') with check (auth.role() = 'authenticated');
exception when duplicate_object then null;
end $$;
