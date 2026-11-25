# AgentVerse

AgentVerse is a planned visual AI agent economy for the Dev3pack Global Hackathon. The golden path is a budgeted mission that discovers a research service, buys it with a verified Solana devnet payment, produces a source-linked report and audio briefing, and shows recorded activity in a replayable city.

**Current state:** Phase 0 foundation and a web mission control preview. The web UI replays simulated events and labels them clearly. The API exposes health and `not-ready` status. Shared packages validate mission plans, project events, rank provider offers and preflight proposed purchases. These pure checks never move funds. Live mission execution, payments, authentication and the 3D city are not implemented yet. See [milestones.md](milestones.md) and [docs/BUILD_LOG.md](docs/BUILD_LOG.md).

## Local setup

Requires Node 20.9+ and pnpm 12. Copy `.env.example` to `.env` and keep secrets out of Git. Fixture mode requires no paid API credentials.

```bash
pnpm install
pnpm dev
```

The web app listens on port 3000 and the API on port 4000 by default. The preview currently runs entirely in the browser and does not call the API. `GET /health` reports process liveness; `GET /ready` returns 503 until required integrations work. Package installation needs network access because the local registry was unavailable in the initial workspace session. The current environment also blocks local server sockets, so HTTP and browser interaction tests have not run here.

## Safety boundaries

Only Solana devnet is permitted. Fixture payments must be visibly labeled as simulated and never receive Explorer links. Live mode cannot start with the fixture payment adapter. Credentials and signing keys are server-only and must not be committed.

The repository can remain private during development, but the hackathon may require an open-source submission; verify the official dashboard rules before submitting.
