-- One artifact of each kind per task, so a retried task cannot duplicate output.
create unique index artifacts_task_kind_unique on public.artifacts (task_id, kind) where task_id is not null;

-- claim_job may be scoped to one mission (used by tests and targeted runs).
drop function public.claim_job(text, integer);

create function public.claim_job(p_worker text, p_lease_seconds integer default 60, p_mission_id uuid default null)
returns setof public.jobs
language plpgsql
set search_path = ''
as $$
declare
  v_id uuid;
begin
  select id into v_id
  from public.jobs
  where ((status = 'queued' and available_at <= now()) or (status = 'running' and lease_until < now()))
    and (p_mission_id is null or mission_id = p_mission_id)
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

revoke all on function public.claim_job(text, integer, uuid) from public, anon, authenticated;
grant execute on function public.claim_job(text, integer, uuid) to service_role;
