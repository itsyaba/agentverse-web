# AgentVerse

AgentVerse is a planned visual AI agent economy for the Dev3pack Global Hackathon. The golden path is a budgeted mission that discovers a research service, buys it with a verified Solana devnet payment, produces a source-linked report and audio briefing, and shows recorded activity in a replayable city.

**Current state:** Phase 0 foundation and a web mission control preview. The web UI replays simulated events and labels them clearly. The API exposes health and `not-ready` status. Shared packages validate mission plans, project events, rank provider offers and preflight proposed purchases. These pure checks never move funds. Live mission execution, payments, authentication and the 3D city are not implemented yet. See [milestones.md](milestones.md) and [docs/BUILD_LOG.md](docs/BUILD_LOG.md).

## Local setup

Requires Node 20.9+ (CI uses Node 24) and pnpm 12. Copy `.env.example` to `.env` and keep secrets out of Git. Fixture mode needs no paid API credentials.

```bash
pnpm install --frozen-lockfile
pnpm dev          # web on :3000, API on :4000
pnpm check        # lint + typecheck + test + build
```

Database (needs Docker):

```bash
pnpm db:start     # local Supabase: API :54321, Postgres :54322, Studio :54323
pnpm db:reset     # re-apply migrations and supabase/seed.sql from zero (destroys local data)
pnpm test:db      # Postgres + API integration tests against the local stack (real Auth tokens)
```

Individual checks: `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm build`. Single apps: `pnpm dev:web`, `pnpm dev:api`.

For the API, copy `.env.example` to `.env`; its `DATABASE_URL` and `SUPABASE_URL` point at the local stack. API routes live under `/v1` and need a Supabase access token; POST routes need an `Idempotency-Key` header. The web preview still runs entirely in the browser and does not call the API yet (M7). `GET /health` reports process liveness; `GET /ready` returns 200 once the database and auth are reachable, and lists every integration's mode.

## Safety boundaries

Only Solana devnet is permitted. Fixture payments must be visibly labeled as simulated and never receive Explorer links. Live mode cannot start with the fixture payment adapter. Credentials and signing keys are server-only and must not be committed.

The repository can remain private during development, but the hackathon may require an open-source submission; verify the official dashboard rules before submitting.
