# Demo runbook

## A. Fixture demo (no keys, fully local)

Needs Docker, Node 20.9+, pnpm 12.

```bash
pnpm install --frozen-lockfile
cp .env.example .env
pnpm db:start                      # prints the anon key: put it in NEXT_PUBLIC_SUPABASE_ANON_KEY
                                   # and the service key in SUPABASE_SERVICE_ROLE_KEY
pnpm db:reset                      # migrations + seed (local data only)
pnpm dev                           # web :3000, API :4000, worker, SCOUT :4021, ECHO :4022
```

1. Open http://localhost:3000, create an account, then create a company.
2. Mission: *"I want to launch a coffee delivery startup in Addis Ababa. Research competitors, identify opportunities, recommend a marketing strategy, and create a short audio briefing."* Set the budget cap to `0.5` and auto-approve to `0.05`, so each purchase waits for you.
3. Start the mission. Approve the SCOUT payment, then the ECHO payment.
4. Point out the honest labels: payments are **simulated**, with no transaction and no Explorer link, and the report and audio are marked as fixture content.
5. Click **Open city**. Watch the buildings, the payment arcs (grey dashed = simulated) and the data packets. Click Treasury to inspect payments. Press **Replay** and scrub with the keyboard (Home/End).
6. Second short demo: a new mission where you **reject** the payment shows the mission failing with no spend. You can also cancel a running mission.

The same flow runs automatically with `pnpm test:e2e`.

## B. Live demo (devnet + real content)

Set the following in `.env`, then restart `pnpm dev`:

```
APP_MODE=live
PAYMENT_MODE=direct-devnet
ATLAS_MODE=live    LLM_API_KEY=…  LLM_BASE_URL=…  LLM_MODEL=…
SCOUT_MODE=live    FIRECRAWL_API_KEY=…
ECHO_MODE=live     ELEVENLABS_API_KEY=…  ELEVENLABS_VOICE_ID=…
```

Wallets:

```bash
pnpm setup:devnet      # isolated keypairs in .secrets/devnet (never overwritten); tries an airdrop
# if the airdrop is refused, fund the printed buyer address with devnet SOL at faucet.solana.com
pnpm setup:devnet      # again: creates a valueless test mint (or pass --mint <devnet USDC>), token
                       # accounts, and prints the SOLANA_TEST_MINT / AGENT_BUYER_KEYPAIR_PATH /
                       # SCOUT_PAY_TO / ECHO_PAY_TO lines to copy into .env
pnpm devnet:register   # sets recipient wallets and test-mint offers in the registry (public data only)
pnpm check:devnet      # must pass before demoing
```

During the run, keep a Solana Explorer tab open on devnet. Each confirmed payment shows a receipt with a signature that links to Explorer. If devnet is down, show the recorded genuine run or the fixture mode, and say which one it is. Never present a recording as proof that the current run settled.

## Evidence to keep (no secrets)

- Transaction signatures from a live run, which can be checked on Explorer.
- A screen recording of the live run.
- `pnpm check`, `pnpm test:db` and `pnpm test:e2e` output.
