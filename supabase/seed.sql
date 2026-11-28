-- Public, non-secret provider metadata for local development.
-- Wallet addresses stay null until isolated devnet recipient wallets are
-- generated and verified (M6). Live missions refuse offers without a recipient.
-- Mint: Circle devnet USDC (6 decimals). Re-verify on chain with `pnpm check:devnet`.

insert into public.agents (id, slug, name, role, capabilities, provider_url, wallet_address, active)
values
  ('a0000000-0000-4000-8000-000000000000', 'atlas', 'ATLAS', 'Mission manager (internal)',
   '["analysis"]'::jsonb, 'internal://atlas', null, true),
  ('a0000000-0000-4000-8000-000000000001', 'scout', 'SCOUT', 'Research provider',
   '["research"]'::jsonb, 'http://localhost:4021', null, true),
  ('a0000000-0000-4000-8000-000000000002', 'echo', 'ECHO', 'Audio provider',
   '["audio"]'::jsonb, 'http://localhost:4022', null, true)
on conflict (id) do nothing;

insert into public.service_offers (id, agent_id, capability, price_base_units, mint, decimals, network, endpoint_path, version, enabled)
values
  ('b0000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-000000000001', 'research',
   100000, '4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU', 6,
   'solana:EtWTRABZaYq6iMfeYKouRu166VU2xqa1', '/v1/research', 1, true),
  ('b0000000-0000-4000-8000-000000000002', 'a0000000-0000-4000-8000-000000000002', 'audio',
   100000, '4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU', 6,
   'solana:EtWTRABZaYq6iMfeYKouRu166VU2xqa1', '/v1/audio', 1, true)
on conflict (id) do nothing;
