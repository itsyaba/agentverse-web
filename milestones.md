# AgentVerse milestones

Status: **in progress**. This tracker translates [AGENTVERSE_PLAN.md](AGENTVERSE_PLAN.md) into work that can be checked. Complete the golden path before adding marketplace breadth or visual polish.

**Planning hold:** November 25–26 are for preparation and rule/integration checks. Per founder direction, do not add feature code until the November 27 kickoff. The [pre-kickoff plan](docs/PREKICKOFF.md) is the execution order and scope-cut guide.

**First build decision (Nov 25):** deliver a polished web mission control slice with clearly simulated fixture events, honest output and spending states, and a shared event reducer. The founder delegated scope and asked for no further questions. This first build is a stepping stone, not a substitute for M1's live provider and devnet acceptance criteria.

**First build progress:** the responsive mission control preview, fixture event stream, spending state and replay controls are implemented and compile. Visual browser inspection and interaction tests remain open because this sandbox blocks browser startup and local server sockets.

## M0 — Readiness and foundation (P0, planning Nov 25–26; execution begins Nov 27)

- [x] Read the full product specification and repository instructions; initialize the greenfield repository.
- [x] Check the public event dates and prize tracks. The official site lists Nov 27–29, 2026 and Best App Overall plus Solana Mobile. The FAQ answers and exact submission time still need confirmation in the participant dashboard.
- [ ] Confirm prebuilding, open source, AI tool, team, mobile eligibility, and deadline rules in the official participant dashboard. Record evidence in `docs/BUILD_LOG.md`.
- [ ] Create a strict TypeScript pnpm workspace with web, API, worker, providers and shared contracts only as each becomes runnable. Commit a lockfile; add lint, typecheck, test and build commands. **Started:** contracts and API are present and pass local typecheck/lint; dependency installation and lockfile remain blocked.
- [ ] Document fixture and live configuration, secret boundaries and setup in README and `.env.example`.
- [ ] Establish local Supabase migrations, Auth, tenant isolation and seeded public provider metadata. Verify migrations and an authorized company creation path. **Started:** an initial schema and read policies are drafted; no database is available for migration or two-user isolation tests.
- [ ] Implement health/readiness endpoints and a fixture mode that boots without paid credentials. **Started:** endpoints and mode validation are written and typechecked; this sandbox did not permit the local socket smoke test.
- [ ] Check x402 V2 devnet facilitator, supported asset, RPC, buyer/recipient wallets and Android development tooling. Select a verified direct devnet fallback if x402 cannot settle.

**Exit:** a contributor can boot the documented stack, run checks, create an authorized company and see truthful integration readiness. No secrets are tracked.

## M1 — First useful mission (P0, Nov 27)

- [ ] Define runtime validated mission, task, offer, money, artifact and event contracts. Reject invalid or cyclic plans before spending. **Started:** plan validation, money/status schemas, a first event union and replay projection exist; offer/artifact contracts and persistent validation remain.
- [ ] Persist missions, task DAG, jobs and sequenced events; enforce company membership for every read and mutation.
- [ ] Add atomic budget reservation, idempotent payment intents, approval threshold, confirmation/reconciliation and receipt storage. **Started:** pure quote/cap/threshold preflight exists; it cannot authorize spending or replace an atomic database reservation.
- [ ] Build ATLAS's bounded planner/executor and runtime provider selection. Use a visibly labeled template planner only when live model access is unavailable. **Started:** a validated three-task template and deterministic eligible-offer ranking are implemented; no worker or live planner is running.
- [ ] Expose independently addressed SCOUT and ECHO services. Integrate Firecrawl and ElevenLabs with validated outputs; make fixture adapters explicit.
- [ ] Build a basic web mission form, status/events view, source-linked report, audio player and real receipt view.
- [ ] Confirm at least one actual Solana devnet service payment and link the verified signature to its request. Never count a fixture as settlement.

**Exit:** one founder can run research-to-audio end to end. A duplicate request cannot charge twice. Fixture and live results are clearly distinguished.

## M2 — City, replay and mobile (P0, Nov 28)

- [ ] Create a distinctive, accessible operations interface with a procedural isometric Three.js city. Provide a usable list fallback without WebGL.
- [ ] Map persisted events through one pure reducer for both live status and replay. Show gaps, pending payment and confirmed payment accurately.
- [ ] Add private Realtime delivery with ordered catch-up, agent inspection, budget view, report/audio and receipt panels.
- [ ] Build the Android companion with authenticated mission status, wallet connection and a stored-intent approval flow if entering the mobile track.
- [ ] Verify replay reaches the same final state and an approval-required mission resumes correctly.

**Exit:** the city reflects actual events, replay has no side effects, and mobile approval works in an Android development build if the track is pursued.

## M3 — Reliability and submission (P0, Nov 29)

- [ ] Test tenant isolation, concurrent cap enforcement, duplicate purchases, invalid payment terms, rejection, cancellation, provider failure, uncertain settlement and restart recovery.
- [ ] Check responsive layouts, keyboard access, reduced motion, WebGL fallback and readable error states on actual browser sizes.
- [ ] Repeat a clean fixture run and an opt-in live devnet run. Record commands, results, real signature and demo evidence without secrets.
- [ ] Confirm the exact deadline and required submission fields. Publish source if the event requires open source; a private repository alone may not qualify.
- [ ] Prepare a concise demo and document every simulated or incomplete integration.

**Exit:** reproducible demo, passing checks or recorded limitations, and submission materials whose claims match the evidence.

## M4 — Expansion (P1, only after M0–M3 pass)

- [ ] Competing offers and a real provider switch; separate analysis/review services.
- [ ] Marketplace profiles and earned performance; additional paid services and optional mobile funding.

P2 items in the specification remain post-hackathon work. A custom token, unrestricted tools and mainnet settlement are outside this build.

## Current decisions and dependencies

- **Workspace:** `/home/yeab/Projects/agentverse`; the supplied plan is copied here unchanged.
- **Build order:** web golden path first, Android only after the core path is credible.
- **Modes:** fixture for local development; live integrations only with configured credentials and verified devnet support.
- **Needed from founder:** event dashboard rules, intended track, API credentials/credits, Supabase project or local CLI, funded isolated devnet wallet, and Android device/emulator details. Work that does not depend on these continues.
- **Source:** [official event site](https://hack.dev3pack.xyz/) and [FAQ](https://hack.dev3pack.xyz/faq). FAQ answer text was not available to the text reader on Nov 25; verify in the participant dashboard.
