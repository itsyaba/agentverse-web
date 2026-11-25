-- Phase 0 foundation. Apply only to a dedicated AgentVerse Supabase project.
-- All writes are reserved for a trusted server path; authenticated clients get
-- tenant-scoped reads of company/mission data and public provider metadata.

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null check (char_length(display_name) between 1 and 80),
  created_at timestamptz not null default now()
);

create table public.companies (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id),
  name text not null check (char_length(name) between 1 and 100),
  created_at timestamptz not null default now()
);

create table public.company_members (
  company_id uuid not null references public.companies(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null check (role in ('owner', 'member')),
  created_at timestamptz not null default now(),
  primary key (company_id, user_id)
);

create table public.agents (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z][a-z0-9-]{1,40}$'),
  name text not null check (char_length(name) between 1 and 80),
  role text not null,
  capabilities jsonb not null default '[]'::jsonb check (jsonb_typeof(capabilities) = 'array'),
  provider_url text not null,
  wallet_address text,
  active boolean not null default false,
  config_version integer not null default 1 check (config_version > 0),
  created_at timestamptz not null default now()
);

create table public.service_offers (
  id uuid primary key default gen_random_uuid(),
  agent_id uuid not null references public.agents(id) on delete cascade,
  capability text not null check (capability in ('research', 'audio', 'analysis', 'review')),
  price_base_units numeric(39,0) not null check (price_base_units >= 0),
  mint text not null,
  decimals smallint not null check (decimals between 0 and 18),
  network text not null check (network = 'solana:EtWTRABZaYq6iMfeYKouRu166VU2xqa1'),
  endpoint_path text not null check (endpoint_path ~ '^/v1/[a-z0-9/-]+$'),
  version integer not null default 1 check (version > 0),
  enabled boolean not null default false,
  created_at timestamptz not null default now(),
  unique (agent_id, capability, version)
);

create table public.missions (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  created_by uuid not null references auth.users(id),
  objective text not null check (char_length(objective) between 10 and 4000),
  status text not null default 'draft' check (status in (
    'draft', 'planning', 'running', 'awaiting_approval', 'completed', 'failed', 'cancelled'
  )),
  max_budget_base_units numeric(39,0) not null check (max_budget_base_units >= 0),
  reserved_base_units numeric(39,0) not null default 0 check (reserved_base_units >= 0),
  spent_base_units numeric(39,0) not null default 0 check (spent_base_units >= 0),
  mint text not null,
  decimals smallint not null check (decimals between 0 and 18),
  network text not null check (network = 'solana:EtWTRABZaYq6iMfeYKouRu166VU2xqa1'),
  max_auto_payment_base_units numeric(39,0) not null check (max_auto_payment_base_units >= 0),
  mode text not null check (mode in ('fixture', 'live')),
  created_at timestamptz not null default now(),
  completed_at timestamptz,
  constraint missions_budget_within_cap check (spent_base_units + reserved_base_units <= max_budget_base_units),
  constraint missions_threshold_within_cap check (max_auto_payment_base_units <= max_budget_base_units)
);

create table public.mission_events (
  id uuid primary key default gen_random_uuid(),
  mission_id uuid not null references public.missions(id) on delete cascade,
  sequence bigint not null check (sequence > 0),
  type text not null,
  payload jsonb not null check (jsonb_typeof(payload) = 'object'),
  schema_version integer not null default 1 check (schema_version > 0),
  created_at timestamptz not null default now(),
  unique (mission_id, sequence)
);

create index companies_owner_id_idx on public.companies (owner_id);
create index company_members_user_company_idx on public.company_members (user_id, company_id);
create index service_offers_agent_id_idx on public.service_offers (agent_id);
create index service_offers_enabled_capability_idx on public.service_offers (capability) where enabled;
create index missions_company_status_idx on public.missions (company_id, status);
create index missions_created_by_idx on public.missions (created_by);
create index mission_events_mission_sequence_idx on public.mission_events (mission_id, sequence);

alter table public.profiles enable row level security;
alter table public.companies enable row level security;
alter table public.company_members enable row level security;
alter table public.agents enable row level security;
alter table public.service_offers enable row level security;
alter table public.missions enable row level security;
alter table public.mission_events enable row level security;

revoke all on public.profiles, public.companies, public.company_members,
  public.agents, public.service_offers, public.missions, public.mission_events
  from anon, authenticated;
grant select on public.profiles, public.companies, public.company_members,
  public.agents, public.service_offers, public.missions, public.mission_events
  to authenticated;

create policy profiles_read_self on public.profiles
  for select to authenticated using (id = (select auth.uid()));

create policy company_members_read_self on public.company_members
  for select to authenticated using (user_id = (select auth.uid()));

create policy companies_read_member on public.companies
  for select to authenticated using (
    exists (
      select 1 from public.company_members member
      where member.company_id = companies.id
        and member.user_id = (select auth.uid())
    )
  );

create policy agents_read_active on public.agents
  for select to authenticated using (active);

create policy offers_read_enabled on public.service_offers
  for select to authenticated using (
    enabled and exists (
      select 1 from public.agents agent
      where agent.id = service_offers.agent_id and agent.active
    )
  );

create policy missions_read_member on public.missions
  for select to authenticated using (
    exists (
      select 1 from public.company_members member
      where member.company_id = missions.company_id
        and member.user_id = (select auth.uid())
    )
  );

create policy mission_events_read_member on public.mission_events
  for select to authenticated using (
    exists (
      select 1 from public.missions mission
      join public.company_members member on member.company_id = mission.company_id
      where mission.id = mission_events.mission_id
        and member.user_id = (select auth.uid())
    )
  );
