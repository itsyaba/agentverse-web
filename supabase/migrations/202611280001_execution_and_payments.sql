-- M2: execution, payments and tenant-scoped reads.
-- Every money amount is an integer number of token base units. Callers never
-- supply price, recipient, mint or network: these come from stored offers.
-- Privileged functions are executable only by the server role (postgres /
-- service_role). Authenticated clients only read their own tenant's rows.

-- ---------------------------------------------------------------------------
-- Mission additions
-- ---------------------------------------------------------------------------

alter table public.missions
  add column last_event_sequence bigint not null default 0 check (last_event_sequence >= 0),
  add column max_paid_calls integer not null default 4 check (max_paid_calls between 0 and 20),
  add column paid_calls integer not null default 0 check (paid_calls >= 0),
  add column deadline_at timestamptz,
  add column planner text check (planner in ('template', 'model')),
  add column failure_code text check (failure_code ~ '^[A-Z][A-Z0-9_]{1,63}$'),
  add column started_at timestamptz,
  add constraint missions_paid_calls_within_limit check (paid_calls <= max_paid_calls),
  add constraint missions_id_company_unique unique (id, company_id);

-- ---------------------------------------------------------------------------
-- Tasks and dependencies
-- ---------------------------------------------------------------------------

create table public.tasks (
  id uuid primary key default gen_random_uuid(),
  mission_id uuid not null references public.missions(id) on delete cascade,
  plan_key text not null check (plan_key ~ '^[a-z][a-z0-9_-]{0,39}$'),
  capability text not null check (capability in ('research', 'analysis', 'audio', 'review')),
  agent_id uuid references public.agents(id),
  offer_id uuid references public.service_offers(id),
  status text not null default 'queued' check (status in (
    'queued', 'waiting_dependencies', 'discovering', 'awaiting_payment',
    'running', 'validating', 'completed', 'failed', 'cancelled'
  )),
  input jsonb not null default '{}'::jsonb check (jsonb_typeof(input) = 'object'),
  output_ref uuid,
  attempt integer not null default 0 check (attempt >= 0),
  max_attempts integer not null default 3 check (max_attempts between 1 and 5),
  error_code text check (error_code ~ '^[A-Z][A-Z0-9_]{1,63}$'),
  created_at timestamptz not null default now(),
  started_at timestamptz,
  completed_at timestamptz,
  unique (mission_id, plan_key),
  unique (id, mission_id)
);

create table public.task_dependencies (
  mission_id uuid not null references public.missions(id) on delete cascade,
  task_id uuid not null,
  depends_on_task_id uuid not null,
  primary key (task_id, depends_on_task_id),
  check (task_id <> depends_on_task_id),
  foreign key (task_id, mission_id) references public.tasks(id, mission_id) on delete cascade,
  foreign key (depends_on_task_id, mission_id) references public.tasks(id, mission_id) on delete cascade
);

-- ---------------------------------------------------------------------------
-- Durable jobs (server only)
-- ---------------------------------------------------------------------------

create table public.jobs (
  id uuid primary key default gen_random_uuid(),
  mission_id uuid not null references public.missions(id) on delete cascade,
  task_id uuid,
  kind text not null check (kind in ('run_mission', 'reconcile_payment')),
  status text not null default 'queued' check (status in ('queued', 'running', 'succeeded', 'failed', 'cancelled')),
  payload jsonb not null default '{}'::jsonb check (jsonb_typeof(payload) = 'object'),
  lease_owner text,
  lease_until timestamptz,
  attempts integer not null default 0 check (attempts >= 0),
  max_attempts integer not null default 5 check (max_attempts between 1 and 20),
  available_at timestamptz not null default now(),
  last_error text check (char_length(last_error) <= 500),
  idempotency_key text not null unique check (char_length(idempotency_key) between 8 and 200),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (task_id, mission_id) references public.tasks(id, mission_id) on delete cascade
);

-- ---------------------------------------------------------------------------
-- Payments
-- ---------------------------------------------------------------------------

create table public.payment_intents (
  id uuid primary key default gen_random_uuid(),
  mission_id uuid not null references public.missions(id) on delete cascade,
  task_id uuid not null,
  offer_id uuid not null references public.service_offers(id),
  agent_id uuid not null references public.agents(id),
  payer text,
  recipient text,
  mint text not null,
  decimals smallint not null check (decimals between 0 and 18),
  network text not null check (network = 'solana:EtWTRABZaYq6iMfeYKouRu166VU2xqa1'),
  amount_base_units numeric(39,0) not null check (amount_base_units > 0),
  status text not null check (status in (
    'proposed', 'reserved', 'awaiting_approval', 'authorized', 'submitted',
    'confirmed', 'simulated', 'rejected', 'failed', 'unknown'
  )),
  protocol text not null check (protocol in ('fixture', 'x402', 'direct-devnet')),
  idempotency_key text not null unique check (char_length(idempotency_key) between 8 and 200),
  request_id text not null check (char_length(request_id) between 1 and 120),
  tx_signature text unique check (tx_signature ~ '^[1-9A-HJ-NP-Za-km-z]{64,90}$'),
  failure_code text check (failure_code ~ '^[A-Z][A-Z0-9_]{1,63}$'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (task_id, mission_id) references public.tasks(id, mission_id) on delete cascade,
  -- Live payments always name a real recipient and payer; fixture never has a signature.
  check (protocol = 'fixture' or (recipient is not null and payer is not null)),
  check (protocol <> 'fixture' or tx_signature is null),
  check (status <> 'simulated' or protocol = 'fixture'),
  check (status <> 'confirmed' or (protocol <> 'fixture' and tx_signature is not null))
);

create table public.payment_receipts (
  id uuid primary key default gen_random_uuid(),
  intent_id uuid not null unique references public.payment_intents(id) on delete cascade,
  mission_id uuid not null references public.missions(id) on delete cascade,
  signature text not null unique,
  confirmation text not null check (confirmation in ('confirmed', 'finalized')),
  slot bigint check (slot >= 0),
  confirmed_at timestamptz not null default now(),
  actual_amount_base_units numeric(39,0) not null check (actual_amount_base_units > 0),
  explorer_url text not null check (explorer_url ~ '^https://explorer\.solana\.com/tx/[1-9A-HJ-NP-Za-km-z]+\?cluster=devnet$')
);

create table public.approvals (
  id uuid primary key default gen_random_uuid(),
  mission_id uuid not null references public.missions(id) on delete cascade,
  intent_id uuid not null unique references public.payment_intents(id) on delete cascade,
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected', 'expired', 'cancelled')),
  requested_at timestamptz not null default now(),
  expires_at timestamptz not null,
  decided_by uuid references auth.users(id),
  decided_at timestamptz,
  check (expires_at > requested_at)
);

-- ---------------------------------------------------------------------------
-- Artifacts, provider purchases, API idempotency
-- ---------------------------------------------------------------------------

create table public.artifacts (
  id uuid primary key default gen_random_uuid(),
  mission_id uuid not null references public.missions(id) on delete cascade,
  task_id uuid,
  kind text not null check (kind in ('research', 'report', 'narration_script', 'audio')),
  mode text not null check (mode in ('fixture', 'live')),
  storage_path text check (storage_path ~ '^[a-z0-9/_.-]{1,300}$'),
  content jsonb,
  sha256 text not null check (sha256 ~ '^[0-9a-f]{64}$'),
  metadata jsonb not null default '{}'::jsonb check (jsonb_typeof(metadata) = 'object'),
  created_at timestamptz not null default now(),
  foreign key (task_id, mission_id) references public.tasks(id, mission_id) on delete cascade,
  check ((storage_path is null) <> (content is null))
);

alter table public.tasks
  add constraint tasks_output_ref_fkey foreign key (output_ref) references public.artifacts(id);

create table public.provider_purchases (
  provider_id text not null check (provider_id ~ '^[a-z][a-z0-9-]{1,40}$'),
  purchase_key text not null check (char_length(purchase_key) between 8 and 200),
  request_hash text not null check (request_hash ~ '^[0-9a-f]{64}$'),
  status text not null check (status in ('received', 'paid', 'fulfilled', 'failed')),
  payment_reference text,
  result jsonb,
  error_code text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (provider_id, purchase_key)
);

create table public.api_idempotency_keys (
  user_id uuid not null references auth.users(id) on delete cascade,
  key text not null check (char_length(key) between 8 and 200),
  route text not null,
  request_hash text not null check (request_hash ~ '^[0-9a-f]{64}$'),
  response_status integer,
  response_body jsonb,
  created_at timestamptz not null default now(),
  primary key (user_id, key)
);

-- ---------------------------------------------------------------------------
-- Indexes
-- ---------------------------------------------------------------------------

create index tasks_mission_status_idx on public.tasks (mission_id, status);
create index task_dependencies_depends_on_idx on public.task_dependencies (depends_on_task_id);
create index jobs_claimable_idx on public.jobs (available_at) where status = 'queued';
create index jobs_lease_idx on public.jobs (lease_until) where status = 'running';
create index jobs_mission_idx on public.jobs (mission_id);
create index payment_intents_mission_idx on public.payment_intents (mission_id, status);
create index payment_intents_pending_idx on public.payment_intents (status) where status in ('submitted', 'unknown');
create index approvals_mission_status_idx on public.approvals (mission_id, status);
create index artifacts_mission_idx on public.artifacts (mission_id);
create index payment_receipts_mission_idx on public.payment_receipts (mission_id);

-- ---------------------------------------------------------------------------
-- RLS: tenant-scoped reads; no client writes
-- ---------------------------------------------------------------------------

create function public.is_mission_member(p_mission_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.missions m
    join public.company_members cm on cm.company_id = m.company_id
    where m.id = p_mission_id and cm.user_id = (select auth.uid())
  );
$$;

revoke all on function public.is_mission_member(uuid) from public, anon;
grant execute on function public.is_mission_member(uuid) to authenticated;

alter table public.tasks enable row level security;
alter table public.task_dependencies enable row level security;
alter table public.jobs enable row level security;
alter table public.payment_intents enable row level security;
alter table public.payment_receipts enable row level security;
alter table public.approvals enable row level security;
alter table public.artifacts enable row level security;
alter table public.provider_purchases enable row level security;
alter table public.api_idempotency_keys enable row level security;

revoke all on public.tasks, public.task_dependencies, public.jobs, public.payment_intents,
  public.payment_receipts, public.approvals, public.artifacts, public.provider_purchases,
  public.api_idempotency_keys
  from anon, authenticated;

grant select on public.tasks, public.task_dependencies, public.payment_intents,
  public.payment_receipts, public.approvals, public.artifacts
  to authenticated;

create policy tasks_read_member on public.tasks
  for select to authenticated using ((select public.is_mission_member(mission_id)));
create policy task_dependencies_read_member on public.task_dependencies
  for select to authenticated using ((select public.is_mission_member(mission_id)));
create policy payment_intents_read_member on public.payment_intents
  for select to authenticated using ((select public.is_mission_member(mission_id)));
create policy payment_receipts_read_member on public.payment_receipts
  for select to authenticated using ((select public.is_mission_member(mission_id)));
create policy approvals_read_member on public.approvals
  for select to authenticated using ((select public.is_mission_member(mission_id)));
create policy artifacts_read_member on public.artifacts
  for select to authenticated using ((select public.is_mission_member(mission_id)));
-- jobs, provider_purchases and api_idempotency_keys have RLS enabled and no
-- policies: clients cannot read or write them at all.

-- ---------------------------------------------------------------------------
-- Profiles are created by the database when an auth user signs up
-- ---------------------------------------------------------------------------

create function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, display_name)
  values (
    new.id,
    left(coalesce(
      nullif(trim(new.raw_user_meta_data ->> 'display_name'), ''),
      nullif(split_part(coalesce(new.email, ''), '@', 1), ''),
      'Founder'
    ), 80)
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

revoke all on function public.handle_new_user() from public, anon, authenticated;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------------------
-- Event store: per-mission monotonic sequence, serialized by the mission row
-- ---------------------------------------------------------------------------

create function public.append_mission_event(p_mission_id uuid, p_type text, p_payload jsonb)
returns bigint
language plpgsql
set search_path = ''
as $$
declare
  v_sequence bigint;
begin
  if p_type !~ '^[a-z]+\.[a-z_]+$' then
    raise exception 'INVALID_EVENT_TYPE';
  end if;
  update public.missions
    set last_event_sequence = last_event_sequence + 1
    where id = p_mission_id
    returning last_event_sequence into v_sequence;
  if v_sequence is null then
    raise exception 'MISSION_NOT_FOUND';
  end if;
  insert into public.mission_events (mission_id, sequence, type, payload)
  values (p_mission_id, v_sequence, p_type, p_payload);
  return v_sequence;
end;
$$;

-- ---------------------------------------------------------------------------
-- Budget reservation. Price, recipient and asset come from the stored offer.
-- ---------------------------------------------------------------------------

create function public.money_json(p_network text, p_mint text, p_decimals smallint, p_amount numeric)
returns jsonb
language sql
immutable
set search_path = ''
as $$
  select jsonb_build_object('network', p_network, 'mint', p_mint, 'decimals', p_decimals, 'baseUnits', p_amount::text);
$$;

create function public.reserve_payment(
  p_mission_id uuid,
  p_task_id uuid,
  p_offer_id uuid,
  p_protocol text,
  p_payer text,
  p_idempotency_key text,
  p_request_id text,
  p_approval_ttl interval default interval '15 minutes'
)
returns table (intent_id uuid, intent_status text)
language plpgsql
set search_path = ''
as $$
declare
  v_mission public.missions%rowtype;
  v_offer public.service_offers%rowtype;
  v_agent public.agents%rowtype;
  v_task public.tasks%rowtype;
  v_existing public.payment_intents%rowtype;
  v_intent_id uuid;
  v_status text;
  v_approval_id uuid;
begin
  -- Lock the mission first: every reservation on a mission is serialized.
  select * into v_mission from public.missions where id = p_mission_id for update;
  if not found then raise exception 'MISSION_NOT_FOUND'; end if;

  select * into v_existing from public.payment_intents where idempotency_key = p_idempotency_key;
  if found then
    if v_existing.mission_id <> p_mission_id or v_existing.task_id <> p_task_id
       or v_existing.offer_id <> p_offer_id or v_existing.protocol <> p_protocol then
      raise exception 'IDEMPOTENCY_CONFLICT';
    end if;
    return query select v_existing.id, v_existing.status;
    return;
  end if;

  if v_mission.status <> 'running' then raise exception 'MISSION_NOT_RUNNING'; end if;
  if v_mission.deadline_at is not null and v_mission.deadline_at <= now() then
    raise exception 'MISSION_EXPIRED';
  end if;

  select * into v_task from public.tasks where id = p_task_id and mission_id = p_mission_id;
  if not found then raise exception 'TASK_NOT_FOUND'; end if;
  if v_task.status in ('completed', 'failed', 'cancelled') then raise exception 'TASK_NOT_ACTIVE'; end if;

  select * into v_offer from public.service_offers where id = p_offer_id;
  if not found or not v_offer.enabled then raise exception 'OFFER_DISABLED'; end if;
  select * into v_agent from public.agents where id = v_offer.agent_id;
  if not v_agent.active then raise exception 'OFFER_DISABLED'; end if;
  if v_offer.capability <> v_task.capability then raise exception 'CAPABILITY_MISMATCH'; end if;
  if v_offer.network <> v_mission.network or v_offer.mint <> v_mission.mint
     or v_offer.decimals <> v_mission.decimals then
    raise exception 'ASSET_MISMATCH';
  end if;
  if v_offer.price_base_units <= 0 then raise exception 'ZERO_AMOUNT'; end if;

  if v_mission.mode = 'fixture' then
    if p_protocol <> 'fixture' then raise exception 'PROTOCOL_MODE_MISMATCH'; end if;
  else
    if p_protocol not in ('x402', 'direct-devnet') then raise exception 'PROTOCOL_MODE_MISMATCH'; end if;
    if v_agent.wallet_address is null or p_payer is null then raise exception 'RECIPIENT_UNCONFIGURED'; end if;
  end if;

  if v_mission.paid_calls >= v_mission.max_paid_calls then raise exception 'CALL_LIMIT'; end if;
  if v_mission.spent_base_units + v_mission.reserved_base_units + v_offer.price_base_units
     > v_mission.max_budget_base_units then
    raise exception 'BUDGET_EXCEEDED';
  end if;

  v_status := case
    when v_offer.price_base_units > v_mission.max_auto_payment_base_units then 'awaiting_approval'
    else 'authorized'
  end;

  insert into public.payment_intents (
    mission_id, task_id, offer_id, agent_id, payer, recipient, mint, decimals, network,
    amount_base_units, status, protocol, idempotency_key, request_id
  ) values (
    p_mission_id, p_task_id, p_offer_id, v_agent.id,
    case when p_protocol = 'fixture' then null else p_payer end,
    case when p_protocol = 'fixture' then null else v_agent.wallet_address end,
    v_offer.mint, v_offer.decimals, v_offer.network, v_offer.price_base_units,
    v_status, p_protocol, p_idempotency_key, p_request_id
  ) returning id into v_intent_id;

  update public.missions
    set reserved_base_units = reserved_base_units + v_offer.price_base_units,
        paid_calls = paid_calls + 1
    where id = p_mission_id;

  perform public.append_mission_event(p_mission_id, 'payment.proposed', jsonb_build_object(
    'intentId', v_intent_id,
    'taskId', p_task_id,
    'toAgentId', v_agent.id,
    'protocol', p_protocol,
    'amount', public.money_json(v_offer.network, v_offer.mint, v_offer.decimals, v_offer.price_base_units)
  ));

  if v_status = 'awaiting_approval' then
    insert into public.approvals (mission_id, intent_id, expires_at)
      values (p_mission_id, v_intent_id, now() + p_approval_ttl)
      returning id into v_approval_id;
    update public.missions set status = 'awaiting_approval' where id = p_mission_id;
    perform public.append_mission_event(p_mission_id, 'approval.requested', jsonb_build_object(
      'approvalId', v_approval_id, 'intentId', v_intent_id
    ));
  end if;

  return query select v_intent_id, v_status;
end;
$$;

-- Release a reservation. Before submission any failure is definitive. After
-- submission (submitted/unknown) the caller must assert a definitive chain result.
create function public.fail_payment(p_intent_id uuid, p_code text, p_definitive boolean default false)
returns void
language plpgsql
set search_path = ''
as $$
declare
  v_intent public.payment_intents%rowtype;
begin
  select * into v_intent from public.payment_intents where id = p_intent_id;
  if not found then raise exception 'INTENT_NOT_FOUND'; end if;
  perform 1 from public.missions where id = v_intent.mission_id for update;
  select * into v_intent from public.payment_intents where id = p_intent_id for update;

  if v_intent.status in ('confirmed', 'simulated', 'rejected', 'failed') then
    raise exception 'INTENT_TERMINAL';
  end if;
  if v_intent.status in ('submitted', 'unknown') and not p_definitive then
    raise exception 'SETTLEMENT_UNCERTAIN';
  end if;

  update public.payment_intents
    set status = 'failed', failure_code = p_code, updated_at = now()
    where id = p_intent_id;
  update public.missions
    set reserved_base_units = reserved_base_units - v_intent.amount_base_units
    where id = v_intent.mission_id;
  if v_intent.status = 'awaiting_approval' then
    update public.approvals set status = 'cancelled', decided_at = now()
      where intent_id = p_intent_id and status = 'pending';
    update public.missions set status = 'running'
      where id = v_intent.mission_id and status = 'awaiting_approval';
  end if;
  perform public.append_mission_event(v_intent.mission_id, 'payment.failed', jsonb_build_object(
    'intentId', p_intent_id, 'reasonCode', p_code
  ));
end;
$$;

create function public.mark_payment_submitted(p_intent_id uuid, p_signature text)
returns void
language plpgsql
set search_path = ''
as $$
declare
  v_intent public.payment_intents%rowtype;
begin
  select * into v_intent from public.payment_intents where id = p_intent_id for update;
  if not found then raise exception 'INTENT_NOT_FOUND'; end if;
  if v_intent.protocol = 'fixture' then raise exception 'FIXTURE_HAS_NO_SIGNATURE'; end if;
  if v_intent.status <> 'authorized' then raise exception 'INTENT_NOT_AUTHORIZED'; end if;
  update public.payment_intents
    set status = 'submitted', tx_signature = p_signature, updated_at = now()
    where id = p_intent_id;
  perform public.append_mission_event(v_intent.mission_id, 'payment.submitted', jsonb_build_object(
    'intentId', p_intent_id, 'signature', p_signature
  ));
end;
$$;

create function public.mark_payment_unknown(p_intent_id uuid)
returns void
language plpgsql
set search_path = ''
as $$
declare
  v_intent public.payment_intents%rowtype;
begin
  select * into v_intent from public.payment_intents where id = p_intent_id for update;
  if not found then raise exception 'INTENT_NOT_FOUND'; end if;
  if v_intent.status = 'unknown' then return; end if;
  if v_intent.status <> 'submitted' then raise exception 'INTENT_NOT_SUBMITTED'; end if;
  update public.payment_intents set status = 'unknown', updated_at = now() where id = p_intent_id;
  perform public.append_mission_event(v_intent.mission_id, 'payment.unknown', jsonb_build_object(
    'intentId', p_intent_id, 'signature', v_intent.tx_signature
  ));
end;
$$;

-- Called only after the server verified the transaction on chain.
create function public.confirm_payment(
  p_intent_id uuid,
  p_signature text,
  p_actual_amount numeric,
  p_confirmation text,
  p_slot bigint
)
returns uuid
language plpgsql
set search_path = ''
as $$
declare
  v_intent public.payment_intents%rowtype;
  v_receipt_id uuid;
begin
  select * into v_intent from public.payment_intents where id = p_intent_id;
  if not found then raise exception 'INTENT_NOT_FOUND'; end if;
  perform 1 from public.missions where id = v_intent.mission_id for update;
  select * into v_intent from public.payment_intents where id = p_intent_id for update;

  if v_intent.status = 'confirmed' then
    select id into v_receipt_id from public.payment_receipts where intent_id = p_intent_id;
    return v_receipt_id;
  end if;
  if v_intent.protocol = 'fixture' then raise exception 'FIXTURE_CANNOT_CONFIRM'; end if;
  if v_intent.status not in ('submitted', 'unknown') then raise exception 'INTENT_NOT_SUBMITTED'; end if;
  if v_intent.tx_signature is distinct from p_signature then raise exception 'SIGNATURE_MISMATCH'; end if;
  if p_actual_amount <> v_intent.amount_base_units then raise exception 'AMOUNT_MISMATCH'; end if;

  update public.payment_intents set status = 'confirmed', updated_at = now() where id = p_intent_id;
  update public.missions
    set reserved_base_units = reserved_base_units - v_intent.amount_base_units,
        spent_base_units = spent_base_units + v_intent.amount_base_units
    where id = v_intent.mission_id;
  insert into public.payment_receipts (
    intent_id, mission_id, signature, confirmation, slot, actual_amount_base_units, explorer_url
  ) values (
    p_intent_id, v_intent.mission_id, p_signature, p_confirmation, p_slot, p_actual_amount,
    'https://explorer.solana.com/tx/' || p_signature || '?cluster=devnet'
  ) returning id into v_receipt_id;

  perform public.append_mission_event(v_intent.mission_id, 'payment.confirmed', jsonb_build_object(
    'intentId', p_intent_id,
    'receiptId', v_receipt_id,
    'signature', p_signature,
    'amount', public.money_json(v_intent.network, v_intent.mint, v_intent.decimals, p_actual_amount)
  ));
  return v_receipt_id;
end;
$$;

-- Fixture mode only: moves simulated spend so budgets behave, without a receipt.
create function public.settle_simulated_payment(p_intent_id uuid)
returns void
language plpgsql
set search_path = ''
as $$
declare
  v_intent public.payment_intents%rowtype;
begin
  select * into v_intent from public.payment_intents where id = p_intent_id;
  if not found then raise exception 'INTENT_NOT_FOUND'; end if;
  perform 1 from public.missions where id = v_intent.mission_id for update;
  select * into v_intent from public.payment_intents where id = p_intent_id for update;

  if v_intent.status = 'simulated' then return; end if;
  if v_intent.protocol <> 'fixture' then raise exception 'NOT_FIXTURE'; end if;
  if v_intent.status <> 'authorized' then raise exception 'INTENT_NOT_AUTHORIZED'; end if;

  update public.payment_intents set status = 'simulated', updated_at = now() where id = p_intent_id;
  update public.missions
    set reserved_base_units = reserved_base_units - v_intent.amount_base_units,
        spent_base_units = spent_base_units + v_intent.amount_base_units
    where id = v_intent.mission_id;
  perform public.append_mission_event(v_intent.mission_id, 'payment.simulated', jsonb_build_object(
    'intentId', p_intent_id,
    'amount', public.money_json(v_intent.network, v_intent.mint, v_intent.decimals, v_intent.amount_base_units)
  ));
end;
$$;

-- Founder decision on a stored intent. Only company owners may decide.
create function public.decide_approval(p_approval_id uuid, p_user_id uuid, p_approve boolean)
returns text
language plpgsql
set search_path = ''
as $$
declare
  v_approval public.approvals%rowtype;
  v_intent public.payment_intents%rowtype;
  v_result text;
begin
  select * into v_approval from public.approvals where id = p_approval_id;
  if not found then raise exception 'APPROVAL_NOT_FOUND'; end if;
  perform 1 from public.missions m
    join public.company_members cm on cm.company_id = m.company_id
    where m.id = v_approval.mission_id and cm.user_id = p_user_id and cm.role = 'owner';
  if not found then raise exception 'APPROVAL_NOT_FOUND'; end if;

  perform 1 from public.missions where id = v_approval.mission_id for update;
  select * into v_approval from public.approvals where id = p_approval_id for update;
  if v_approval.status <> 'pending' then raise exception 'APPROVAL_ALREADY_DECIDED'; end if;
  select * into v_intent from public.payment_intents where id = v_approval.intent_id for update;
  if v_intent.status <> 'awaiting_approval' then raise exception 'INTENT_NOT_AWAITING_APPROVAL'; end if;

  v_result := case
    when v_approval.expires_at <= now() then 'expired'
    when p_approve then 'approved'
    else 'rejected'
  end;

  update public.approvals
    set status = v_result, decided_by = p_user_id, decided_at = now()
    where id = p_approval_id;

  if v_result = 'approved' then
    update public.payment_intents set status = 'authorized', updated_at = now() where id = v_intent.id;
  else
    update public.payment_intents
      set status = 'rejected',
          failure_code = case when v_result = 'expired' then 'APPROVAL_EXPIRED' else 'APPROVAL_REJECTED' end,
          updated_at = now()
      where id = v_intent.id;
    update public.missions
      set reserved_base_units = reserved_base_units - v_intent.amount_base_units
      where id = v_intent.mission_id;
  end if;

  update public.missions set status = 'running'
    where id = v_intent.mission_id and status = 'awaiting_approval';

  perform public.append_mission_event(v_intent.mission_id, 'approval.decided', jsonb_build_object(
    'approvalId', p_approval_id, 'intentId', v_intent.id, 'decision', v_result
  ));
  if v_result <> 'approved' then
    perform public.append_mission_event(v_intent.mission_id, 'payment.rejected', jsonb_build_object(
      'intentId', v_intent.id,
      'reasonCode', case when v_result = 'expired' then 'APPROVAL_EXPIRED' else 'APPROVAL_REJECTED' end
    ));
  end if;
  return v_result;
end;
$$;

-- ---------------------------------------------------------------------------
-- Job claim: at-least-once delivery with leases
-- ---------------------------------------------------------------------------

create function public.claim_job(p_worker text, p_lease_seconds integer default 60)
returns setof public.jobs
language plpgsql
set search_path = ''
as $$
declare
  v_id uuid;
begin
  select id into v_id
  from public.jobs
  where (status = 'queued' and available_at <= now())
     or (status = 'running' and lease_until < now())
  order by available_at
  for update skip locked
  limit 1;

  if v_id is null then return; end if;

  return query
  update public.jobs
    set status = 'running',
        lease_owner = p_worker,
        lease_until = now() + make_interval(secs => p_lease_seconds),
        attempts = attempts + 1,
        updated_at = now()
    where id = v_id
    returning *;
end;
$$;

-- ---------------------------------------------------------------------------
-- Lock down function execution
-- ---------------------------------------------------------------------------

revoke all on function
  public.append_mission_event(uuid, text, jsonb),
  public.money_json(text, text, smallint, numeric),
  public.reserve_payment(uuid, uuid, uuid, text, text, text, text, interval),
  public.fail_payment(uuid, text, boolean),
  public.mark_payment_submitted(uuid, text),
  public.mark_payment_unknown(uuid),
  public.confirm_payment(uuid, text, numeric, text, bigint),
  public.settle_simulated_payment(uuid),
  public.decide_approval(uuid, uuid, boolean),
  public.claim_job(text, integer)
from public, anon, authenticated;

grant execute on function
  public.append_mission_event(uuid, text, jsonb),
  public.money_json(text, text, smallint, numeric),
  public.reserve_payment(uuid, uuid, uuid, text, text, text, text, interval),
  public.fail_payment(uuid, text, boolean),
  public.mark_payment_submitted(uuid, text),
  public.mark_payment_unknown(uuid),
  public.confirm_payment(uuid, text, numeric, text, bigint),
  public.settle_simulated_payment(uuid),
  public.decide_approval(uuid, uuid, boolean),
  public.claim_job(text, integer)
to service_role;
