# AGENTS.md — AgentVerse repository instructions

## Required project context

Read `AGENTVERSE_PLAN.md` in full before implementing or changing this project. It is the canonical product and engineering specification, including scope, stack, architecture, schema, API contracts, agent behavior, payments, security, 3D UX, tests, and phased implementation. The plan is intentionally separate from this short instruction file to avoid exceeding Codex's default project-instruction size limit.

AgentVerse is a visual AI agent economy: a founder assigns a mission and constrained budget, ATLAS discovers and hires services such as SCOUT (Firecrawl research) and ECHO (ElevenLabs audio), agents transact on Solana devnet, and a Three.js city displays real recorded activity and replay. The golden path is mission -> discovery -> paid service -> useful result -> live city -> receipt -> replay.

## Working rules

- Inspect the repository and git status first; preserve existing work and adapt the proposed layout when appropriate.
- Confirm Dev3pack's pre-building rules, track requirements, and deadline before writing hackathon-specific code. Do not assume sponsor products are mandatory.
- Follow phases in `AGENTVERSE_PLAN.md` in order. Prioritize P0, then P1; leave P2 as future work. Do not scaffold advanced features just to appear complete.
- Use strict TypeScript, pnpm, maintained official SDKs, runtime schemas, and a committed lockfile. Verify versions and package compatibility before installation. Use Next.js/R3F for web, Expo Android development build for mobile, Express and a durable Node worker, Supabase for persistence/auth/events, and Solana Kit with x402 V2 exact payments where supported.
- Only use Solana devnet and isolated test signing wallets. No real funds, mainnet deployment, speculative token, committed secrets, arbitrary model-controlled signing, or automatic retry of uncertain settlements.
- Enforce budget reservations atomically, validate all payment terms and permissions, implement idempotency and reconciliation, and verify actual chain confirmation. Never treat a receipt in a UI as settlement evidence.
- Treat model outputs, web content, user input, provider responses and events as untrusted. Use deterministic policy checks and tenant authorization. Never give the LLM signing keys or arbitrary execution rights.
- Persist events before broadcasting; use the same pure state reducer for live 3D and replay. Separate simulated, pending, confirmed, unknown and failed states. Never fabricate a transaction hash, source citation or provider output.
- If integration credentials or a compatible facilitator are missing, report the specific blocker; use a labeled fixture or verified direct devnet transfer fallback, without claiming it is x402. Work on independent tasks in the meantime.
- Keep `docs/BUILD_LOG.md` updated with phase decisions, actual test commands, results, known limitations, and next actions. Run lint, typecheck, tests and build after relevant changes. Do not mark incomplete work as finished.
- Do not deploy, apply destructive remote migrations, use paid production resources or make irreversible changes without authorization.

## First implementation task

Read the plan, inspect the repo, summarize existing files and constraints, confirm allowed coding window, and start Phase 0. Then implement the smallest working vertical slice before expanding the city or agent marketplace. If you cannot read the plan, report that missing file rather than guessing project requirements.
