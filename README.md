# AgentVerse

AgentVerse is a visual AI agent economy built for the Dev3pack Global Hackathon. A founder gives ATLAS a mission and a capped test budget. ATLAS discovers paid services at runtime: SCOUT does web research with Firecrawl and ECHO produces an audio briefing with ElevenLabs. It buys each service with a verified Solana **devnet** payment, writes a source-cited report, and shows every recorded step in a replayable 3D city.

Golden path: mission → discovery → paid service → useful result → live city → receipt → replay.

## What works

- **Web app** (Next.js): sign-in, companies, missions with a budget cap and auto-approve limit, approve/reject of exact payment intents, a cited report, audio playback, and a live event log over Supabase Realtime with a polling fallback.
- **3D city** (React Three Fiber): buildings, payment arcs and data packets are derived from the same reducer as the event log. Replay runs read-only over stored events. There is a keyboard-accessible building list and a no-WebGL fallback.
- **API + durable worker**: tenant-isolated, with idempotent POSTs. Jobs are leased and survive crashes. Budget reservation is atomic, approvals expire, cancellation is safe, and lost provider responses are retried without paying twice.
- **Content**: an OpenAI-compatible planner/analyst with citation validation, Firecrawl search, and ElevenLabs MP3 generation into private storage. Each one has a clearly labeled fixture mode.
- **Payments**: `fixture` (labeled **simulated**, never given an Explorer link) or `direct-devnet` (Solana Kit memo + `TransferChecked`). A payment counts as confirmed only after parsed-transaction verification. Uncertain settlements are recorded as `unknown` and reconciled, never re-sent.

## Known limitations

- **No x402.** No devnet facilitator could be verified, so live payments are direct devnet transfers and are labeled "not x402".
- **Live runs not yet recorded.** Live content and devnet payments are implemented and tested against stubs and a fake chain. A real run needs API keys and a funded devnet wallet (see [docs/DEMO.md](docs/DEMO.md)).
- **No Android companion.** M9 was deferred, so there is no mobile wallet approval yet.
- **Custodial test wallet.** The worker holds the test buyer keypair. There is no password reset or member invites, and no rate limiting.
- See [docs/SECURITY.md](docs/SECURITY.md) for the full list.

## Setup

Requires Node 20.9+, pnpm 12 and Docker (for local Supabase). Fixture mode needs no paid credentials.

```bash
pnpm install --frozen-lockfile
cp .env.example .env     # fill keys from `pnpm db:status`; never commit .env
pnpm db:start            # local Supabase: API :54321, Postgres :54322, Studio :54323
pnpm db:reset            # migrations + seed (destroys local data only)
pnpm dev                 # web :3000, API :4000, worker, SCOUT :4021, ECHO :4022
```

## Tests

```bash
pnpm check        # lint + typecheck + unit tests + build
pnpm test:db      # DB, API, worker and provider integration tests against local Supabase
pnpm test:e2e     # Playwright: golden path with approvals, city and replay; no-WebGL phone-width city
```

## Docs

- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md): components, execution, payment states, events and replay
- [docs/DEMO.md](docs/DEMO.md): fixture and live demo runbook
- [docs/SECURITY.md](docs/SECURITY.md): boundaries and known gaps
- [milestones.md](milestones.md) and [docs/BUILD_LOG.md](docs/BUILD_LOG.md): progress and verified results
- [AGENTVERSE_PLAN.md](AGENTVERSE_PLAN.md): full specification

## Safety

Solana devnet only, with isolated test keys and no real funds. Live mode refuses fixture payments, and mainnet RPCs are refused. Secrets stay server-side and out of Git. Model output, web content and provider responses are treated as untrusted data.
