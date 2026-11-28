# AgentVerse

AgentVerse is a planned visual AI agent economy for the Dev3pack Global Hackathon. The golden path is a budgeted mission that discovers a research service, buys it with a verified Solana devnet payment, produces a source-linked report and audio briefing, and shows recorded activity in a replayable city.

**Current state (M4):** an authenticated mission API (Supabase Auth, tenant isolation, idempotent POSTs), a Postgres schema with atomic budget reservation, and a durable worker in which ATLAS plans a mission, discovers SCOUT and ECHO in the registry, pays them, and stores a report and audio artifact. Everything runs in **fixture mode**: research sources are placeholders, no audio is generated, and payments are `simulated` with no transaction or receipt. Live AI/research/audio (M5), devnet payments (M6), the web app on the API (M7) and the 3D city (M8) are not implemented yet. See [milestones.md](milestones.md) and [docs/BUILD_LOG.md](docs/BUILD_LOG.md).

## Local setup

Requires Node 20.9+ (CI uses Node 24) and pnpm 12. Copy `.env.example` to `.env` and keep secrets out of Git. Fixture mode needs no paid API credentials.

```bash
pnpm install --frozen-lockfile
pnpm dev          # web :3000, API :4000, worker, SCOUT :4021, ECHO :4022
pnpm check        # lint + typecheck + test + build
```

Database (needs Docker):

```bash
pnpm db:start     # local Supabase: API :54321, Postgres :54322, Studio :54323
pnpm db:reset     # re-apply migrations and supabase/seed.sql from zero (destroys local data)
pnpm test:db      # DB, API and worker integration tests against the local stack (real Auth tokens, real provider HTTP)
```

Individual checks: `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm build`. Single apps: `pnpm dev:web`, `pnpm dev:api`, `pnpm dev:worker`, `pnpm dev:providers`.

For the API, copy `.env.example` to `.env`; its `DATABASE_URL` and `SUPABASE_URL` point at the local stack. API routes live under `/v1` and need a Supabase access token; POST routes need an `Idempotency-Key` header. The web preview still runs entirely in the browser and does not call the API yet (M7). `GET /health` reports process liveness; `GET /ready` returns 200 once the database and auth are reachable, and lists every integration's mode.

Starting a mission (`POST /v1/missions/:id/start`) only queues a job; the worker picks it up and drives it. The worker calls only provider origins in `PROVIDER_ALLOWLIST` and authenticates with `INTERNAL_SERVICE_TOKEN` (shared by worker and providers, at least 32 characters; the `.env.example` value is a local placeholder).

## Safety boundaries

Only Solana devnet is permitted. Fixture payments must be visibly labeled as simulated and never receive Explorer links. Live mode cannot start with the fixture payment adapter. Credentials and signing keys are server-only and must not be committed.

The repository can remain private during development, but the hackathon may require an open-source submission; verify the official dashboard rules before submitting.
