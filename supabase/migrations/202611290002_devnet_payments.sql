-- Direct devnet payments: remember the blockhash expiry of a submitted transaction
-- (so "never landed" can be proven), and make every on-chain payment reference
-- usable for at most one provider purchase.

alter table public.payment_intents add column tx_last_valid_block_height bigint check (tx_last_valid_block_height >= 0);

create unique index provider_purchases_payment_reference_unique
  on public.provider_purchases (payment_reference) where payment_reference is not null and payment_reference not like 'fixture:%';

drop function public.mark_payment_submitted(uuid, text);

create function public.mark_payment_submitted(p_intent_id uuid, p_signature text, p_last_valid_block_height bigint default null)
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
  -- Re-marking with the same signature is a no-op (worker retry after a crash).
  if v_intent.status in ('submitted', 'unknown') and v_intent.tx_signature = p_signature then return; end if;
  if v_intent.status <> 'authorized' then raise exception 'INTENT_NOT_AUTHORIZED'; end if;
  update public.payment_intents
    set status = 'submitted', tx_signature = p_signature, tx_last_valid_block_height = p_last_valid_block_height, updated_at = now()
    where id = p_intent_id;
  perform public.append_mission_event(v_intent.mission_id, 'payment.submitted', jsonb_build_object(
    'intentId', p_intent_id, 'signature', p_signature
  ));
end;
$$;

revoke all on function public.mark_payment_submitted(uuid, text, bigint) from public, anon, authenticated;
grant execute on function public.mark_payment_submitted(uuid, text, bigint) to service_role;
