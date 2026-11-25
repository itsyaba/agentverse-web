# AgentVerse — Product & Engineering Build Specification

> Intelligence meets economy.
>
> Project: Dev3pack Global Hackathon | November 27–29, 2026
> Document status: proposed implementation baseline | Prepared November 24, 2026
> Audience: Codex and human contributors. Place this file at the repository root alongside the companion `AGENTS.md`. If using this file alone, explicitly ask Codex to read it in full before coding.

## 0. Instructions for Codex

Treat this document as the product brief, technical architecture, implementation contract, and priority order. The goal is a working, demoable application, not a collection of unfinished scaffolds.

- Inspect the existing repository, package manifests, instructions, and git status before changing anything. Preserve existing work; if empty, scaffold the structure below. Do not overwrite unrelated changes.
- Confirm the hackathon's pre-building and submission rules before implementing event-specific code. This planning document does not establish eligibility. If rules are not confirmed, flag the issue; do not assume early implementation is permitted.
- Begin with Phase 0, then implement the vertical slice in order. Stop expanding scope until the current phase passes its acceptance checks.
- Prefer TypeScript, small typed modules, explicit interfaces, structured validation, and maintained official SDKs. Verify compatible package versions and APIs against official documentation before installing. Commit the lockfile. Never invent SDK methods.
- Use actual integrations where credentials and network access permit. If they do not, implement an explicit fixture adapter with a visible SIMULATED badge. Never claim a fixture, synthetic hash, local ledger, or fake payment is a real on-chain settlement.
- Use devnet only. Never deploy to mainnet, request real funds, commit credentials, or give model-generated code access to wallet keys.
- Before each phase, report the planned changes briefly; after it, run relevant tests, report what worked, what was not tested, and the next blocker. Maintain `docs/BUILD_LOG.md` with decisions, commands, test evidence, and known limitations. Do not mark incomplete work as done.
- If an essential integration is blocked, build the adjacent interface and tests, identify the exact missing credential/configuration, and proceed with other independent work. Never silently weaken the payment or tenant security model.
- If time is limited, cut optional features before compromising the golden path: mission -> agent discovery -> paid service -> real result -> live city -> receipt -> replay.

## 1. Product vision

AgentVerse is a visual operating system for an AI agent economy. A human founder creates a virtual company, grants a constrained mission budget, and gives the company an objective. A manager agent plans the job, discovers specialized agents, purchases their services, assembles their output, and reports results. The human can inspect or halt execution from a browser or Android app.

Unlike a chatbot, the product exposes collaboration, costs, task dependencies, payment confirmations, and final artifacts in an interactive Three.js world. Unlike a conventional workflow dashboard, agents can discover services at runtime and choose a provider within a policy. Unlike a purely decorative crypto city, each animation corresponds to a recorded system event.

**One-line pitch:** Build your AI company, fund its mission, and watch intelligent agents work and transact on Solana.

**Target users:** founders, students, researchers, small businesses, and developers publishing paid AI services. The initial use case is research-to-audio briefing; it is not a general-purpose autonomous business operator.

**Differentiation:** visual observability, budget-aware agent-to-agent commerce, verifiable payment receipts, and replayable collaboration. Do not claim to be the first AI marketplace or that on-chain payment proves output quality.

## 2. Hackathon strategy and scope

The supplied Dev3pack event information lists a Best App Overall on Solana prize pool of $10,000+, a Solana Mobile app award (Seeker phones), and sponsors Firecrawl, ElevenLabs, Supabase, Solana Mobile and Solana. These are opportunities, not proof that every sponsor tool is mandatory. Confirm exact tracks, rules and judging criteria in the event dashboard.

### P0 — must deliver

- Responsive web app with a real, interactive 3D city and a conventional accessible mission view.
- One company, an authenticated founder, a mission form, an operating budget, and a mission detail view.
- ATLAS orchestration with structured task plans, runtime provider selection, and bounded execution.
- SCOUT research service using Firecrawl, and ECHO audio service using ElevenLabs. Analysis and quality checks can run within ATLAS for P0.
- At least one independently addressed paid agent API and one real, confirmed Solana devnet payment linked to a specific service request. Target two paid services if time permits.
- x402 V2 fixed-price service purchase if a compatible facilitator and test asset are available. If blocked, implement verified devnet token transfer as a clearly labeled fallback, not as x402.
- Server-enforced budget, idempotency, policy checks and isolated test signing wallets.
- Supabase-backed mission/task/payment/event persistence and private Realtime updates.
- Source-linked Markdown report, playable audio, and transaction receipts with devnet explorer links.
- Mission replay from persisted events; show confirmed events separately from proposals.
- Android companion with wallet connection, mission status and an approval flow, if entering the mobile track. If resources are constrained, ship the web golden path first and disclose mobile incompleteness.

### P1 — only after P0 works

- A second competing research provider, quotes, ranking, failure recovery, and one genuine provider switch.
- Separate NOVA (analysis) and SENTINEL (review) workers with their own service contracts.
- PIXEL creative/strategy agent; marketplace UI, user-facing agent profiles, performance/reputation derived from completed tasks.
- Additional paid x402 services; voice command input and spoken status updates.
- Budget top-ups via a verified mobile transfer; optional mobile 3D read-only scene.
- Optional on-chain registry integration after verifying devnet support and SDK maturity.

### P2 — post-hackathon vision / explicitly non-goals for P0

Multi-company city, third-party publishing, permissionless agent discovery, cross-company contracts, agent bidding, on-chain treasury with constrained authority, escrow/disputes, verifiable registration and reputation, vector memory, persistent custom personalities, agent earnings dashboard, subscriptions and marketplace commission.

Do not implement a custom token, NFT collection, DAO, general smart contract framework, autonomous trading, unrestricted web browsing, arbitrary tool execution, or multi-chain support. Do not pretend a centralized service registry is decentralized. Rust/Anchor is a stretch unless the organizers explicitly require a deployed program; standard Solana payments are the P0 blockchain primitive.

## 3. Golden path and live demo

Demo prompt: "I want to launch a coffee delivery startup in Addis Ababa. Research competitors, identify opportunities, recommend a marketing strategy, and create a short audio briefing. Maximum service budget: 5 test USDC."

1. Founder connects an Android devnet wallet (mobile track) or signs in on web. Company dashboard shows an illustrative or real funded mission wallet balance, clearly distinguished.
2. Founder enters objective and cap. ATLAS produces a validated task DAG and explains which services it needs. Founder starts mission.
3. ATLAS discovers SCOUT from the service registry at runtime, checks capabilities and price, then calls its paid endpoint. Example service price: 0.10 test USDC.
4. Payment engine authorizes the exact requirement within the mission cap and settles through Solana devnet. SCOUT returns research with URLs, excerpts and retrieval timestamps.
5. ATLAS analyzes results into a structured report. It validates that cited source IDs exist and flags uncertain claims rather than inventing market data.
6. ATLAS requests ECHO's audio service (example 0.10 test USDC). ECHO produces a short MP3 briefing from the approved report. Optionally require an additional approval by using a configured low auto-spend threshold; do not engineer an unsafe real payment to demonstrate it.
7. City changes live as tasks are assigned, work begins, artifacts move, and payments confirm. Founder can open an agent or payment panel during the mission.
8. Final report and audio are available with actual amounts, payment status and transaction links. Replay reproduces event order. Show a policy rejection or a provider failure as a second, short demo.

Example prices are product defaults, not verified market rates. Test assets have no assumed monetary value; provider API usage and SOL network fees are separate costs. Keep the demo output concise and repeatable. Do not hardcode the successful response in live mode.

## 4. Technology stack and decisions

| Area | Selected technology | Reason / constraint |
| --- | --- | --- |
| Monorepo | pnpm workspaces, TypeScript strict | Share types; avoid unnecessary monorepo tooling initially |
| Web | Next.js App Router, React, Tailwind CSS | Dashboard, responsive accessible controls |
| 3D | Three.js, @react-three/fiber, @react-three/drei | Declarative scene and camera controls |
| UI state | Zustand for scene/UI state; server data via fetch/query cache | Do not use UI state as a ledger |
| Motion | R3F useFrame, CSS transitions; optional GSAP | Avoid extra animation dependencies unless useful |
| 3D assets | Procedural geometry first; optional licensed glTF/GLB | Fast, reproducible, low download size |
| Mobile | Expo + React Native + Expo Router, Android development build | Native Mobile Wallet Adapter; Expo Go is not sufficient |
| Mobile wallet | @solana/kit + compatible @wallet-ui/react-native-kit or official MWA adapter | Verify official package compatibility before use |
| API | Node.js LTS, Express, Zod | x402 Express middleware; JSON validation |
| Worker | Dedicated Node.js process; Postgres-backed jobs | Long-running execution outside HTTP requests |
| AI | Configurable OpenAI-compatible provider; structured output/tool calls | Model selection via environment, not hardcoded unstable names |
| Orchestration | Custom typed DAG executor with explicit state transitions | Easier to debug than a large agent framework; LangGraph.js optional later |
| Research | Firecrawl official SDK/API | Search and extract public web sources |
| Voice | ElevenLabs official SDK/API | Generate narration; use licensed/default voice |
| Database/auth | Supabase Postgres, Auth, Storage, Realtime | RLS, durable state, private event delivery |
| Chain | Solana devnet, @solana/kit, compatible SPL-token tooling | Real transfers and confirmation |
| Agent payments | x402 V2 (@x402/core, @x402/express, @x402/fetch, @x402/svm) | HTTP paid resources, exact scheme |
| On-chain contracts | Rust + Anchor, optional | Only if required/feasible after golden path |
| Tests | Vitest, Playwright, API integration tests | Unit policies, event lifecycle, browser golden path |
| CI | GitHub Actions or equivalent | Lint, typecheck, test, build |

Use a single consistent Solana SDK stack; do not mix legacy web3.js and Kit indiscriminately. Pin compatible React / R3F / Next / Expo versions. Use Expo's dependency installer for native modules. Avoid installing packages for planned but unimplemented features.

## 5. Repository layout

Proposed structure (adapt if repository already exists):

```text
agentverse/
  AGENTS.md
  AGENTVERSE_PLAN.md
  README.md
  package.json
  pnpm-workspace.yaml
  pnpm-lock.yaml
  .env.example
  .gitignore
  apps/
    web/
      app/                    # routes and layouts
      components/             # accessible UI
      features/
        city/                 # scene, buildings, effects, event mapping
        missions/             # objective, status, report, replay
        agents/               # agent profiles and registry
        treasury/             # budget and receipts
      lib/                    # API and Supabase clients
    mobile/
      app/                    # Expo Router screens
      components/
      lib/                    # MWA and API clients
    api/
      src/
        server.ts
        routes/
        middleware/           # auth, validation, rate limit, idempotency
        services/             # mission, approvals, artifacts
    worker/
      src/
        worker.ts
        orchestration/
        jobs/
    provider-scout/           # paid HTTP service, separate process
    provider-echo/            # paid HTTP service, separate process
  packages/
    contracts/                # Zod schemas, TS types, event definitions
    orchestration/            # planner, registry, DAG, state machine
    payments/                 # policy, x402, transfer adapter, receipts
    integrations/             # AI, Firecrawl, ElevenLabs adapters
    db/                       # server repositories, generated DB types
    config/                   # validated server/public env
    ui/                       # optional shared design tokens only
  supabase/
    migrations/
    seed.sql                  # sample non-secret metadata
  scripts/
    seed-demo.ts
    check-devnet.ts
    demo-mission.ts
  docs/
    BUILD_LOG.md
    ARCHITECTURE.md
    DEMO.md
    SECURITY.md
  tests/
    integration/
    e2e/
  programs/                   # optional Anchor program, not scaffolded in P0
```

Shared packages must not expose Node-only code or secrets to web/mobile bundles. Put signing and privileged DB clients behind server-only entrypoints. Run SCOUT/ECHO as independently addressable HTTP services, even if deployed on a single host. Separate providers should receive only the task input needed to fulfill a purchase.

## 6. System architecture

```mermaid
flowchart TD
  Web[Next.js web / Three.js city] --> API[Express API]
  Mobile[Expo Android / Mobile Wallet Adapter] --> API
  API --> DB[(Supabase Postgres + Storage)]
  API --> Jobs[Durable jobs table]
  Jobs --> Worker[Node worker / ATLAS]
  Worker --> LLM[Structured LLM planner]
  Worker --> Registry[Service registry]
  Worker --> Policy[Budget + payment policy]
  Policy --> Buyer[x402 client / isolated devnet signer]
  Buyer --> Scout[SCOUT paid HTTP API]
  Buyer --> Echo[ECHO paid HTTP API]
  Scout --> Firecrawl[Firecrawl]
  Echo --> Voice[ElevenLabs]
  Scout --> Facilitator[x402 facilitator]
  Echo --> Facilitator
  Facilitator --> Chain[Solana devnet]
  Buyer --> Chain
  Worker --> DB
  DB --> Events[Private Realtime events]
  Events --> Web
  Events --> Mobile
```

Authority boundaries:

- Postgres is authoritative for mission orchestration, policy reservations, and event history. Solana is authoritative for actual transfers. Reconcile the two; never infer settlement from a UI event.
- API authenticates founder and checks membership on every operation. Worker uses a restricted server role and validates all job data.
- Planner outputs proposed actions only. The executor chooses whether to run them. The payment module alone signs approved transactions with isolated devnet credentials.
- Realtime is delivery, not persistence. The event table is the canonical replay source.
- Providers are untrusted across the network. Their claims and artifacts are validated and cannot change budgets, instructions or system policies.

## 7. Domain model and persistence

Use UUIDs, UTC timestamps, constraints, generated DB types and tenant-scoped indexes. For money use integer token base units (`numeric(39,0)` or a bounded bigint) and decimal strings at the JSON boundary. Use BigInt/checked integer arithmetic on the server, never floating-point currency. Persist the mint, decimals and network with each amount. For a verified 6-decimal test USDC mint, 0.10 = 100000 base units. Do not assume every token has six decimals.

| Table | Minimum fields / constraints |
| --- | --- |
| profiles | id = auth user id, display_name |
| companies | id, owner_id, name, created_at |
| company_members | company_id, user_id, role; unique pair |
| agents | id, slug, name, role, capabilities JSONB, provider_url, wallet_address, active, config_version; seed public service metadata only |
| service_offers | id, agent_id, capability, price_base_units, mint, network, endpoint_path, version, enabled |
| missions | id, company_id, created_by, objective, status, max_budget_base_units, reserved_base_units, spent_base_units, mint, network, max_auto_payment_base_units, mode, created_at, completed_at |
| tasks | id, mission_id, capability, agent_id nullable, status, input JSONB, output_ref nullable, attempt, max_attempts, error_code, created_at, completed_at |
| task_dependencies | mission_id, task_id, depends_on_task_id; unique pair; validate acyclic DAG |
| jobs | id, mission_id, task_id nullable, kind, status, lease_until, attempts, available_at, idempotency_key unique |
| payment_intents | id, mission_id, task_id, offer_id, payer, recipient, mint, network, amount_base_units, status, protocol, idempotency_key unique, tx_signature nullable, failure_code, created_at |
| payment_receipts | id, intent_id unique, signature unique (one purchase per transaction in P0), confirmation, confirmed_at, actual_amount_base_units, explorer_url |
| approvals | id, mission_id, intent_id unique, requested_by, status, expires_at, decided_by, decided_at |
| artifacts | id, mission_id, task_id, kind, storage_path or safe JSON/text, sha256, metadata, created_at |
| mission_events | id, mission_id, sequence bigint, type, payload JSONB, created_at; unique(mission_id, sequence) |
| provider_purchases | provider_id, purchase_key unique per provider, request_hash, status, payment_reference, result_ref; durable idempotent fulfillment |

Constraints: all amounts nonnegative; spent + reserved <= mission cap; payment and task relations cannot cross tenants/missions; immutable confirmed receipts; no client write permissions for payment, event or budget fields. Index mission status, jobs available time/lease, task mission, and event sequence. Use transaction or row locks for budget reserve/release and sequencing; not a read-then-write from JavaScript. A database function or transaction-capable server connection is required for atomic multi-table updates; separate Supabase REST calls are not atomic.

RLS: founders/members may read their own company data, missions, artifacts, approvals, and events. Other users cannot read them. Global seeded agent offers can be read by authenticated users. Privileged mutations go through the API; restrict grants and `SECURITY DEFINER` functions to the required server role, fixed search_path, validated inputs. Use private storage buckets and authorized signed download URLs. Do not include secrets in event payloads.

## 8. Shared contracts and state machines

Define schemas in `packages/contracts`, validate on every trust boundary. Example TypeScript shape (design contract, not complete implementation):

```ts
type MissionStatus = 'draft' | 'planning' | 'running' | 'awaiting_approval' |
  'completed' | 'failed' | 'cancelled';
type TaskStatus = 'queued' | 'waiting_dependencies' | 'discovering' |
  'awaiting_payment' | 'running' | 'validating' | 'completed' | 'failed' | 'cancelled';
type PaymentStatus = 'proposed' | 'reserved' | 'awaiting_approval' |
  'authorized' | 'submitted' | 'confirmed' | 'rejected' | 'failed' | 'unknown';
type Money = { network: string; mint: string; decimals: number; baseUnits: string };
type AgentOffer = {
  id: string; agentId: string; capability: string; endpoint: string;
  recipient: string; price: Money; version: number;
};
type TaskPlan = {
  id: string; capability: 'research' | 'analysis' | 'audio' | 'review';
  input: Record<string, unknown>; dependsOn: string[];
};
type Source = { id: string; url: string; title: string; excerpt: string; retrievedAt: string };
type ResearchResult = { summary: string; sources: Source[]; limitations: string[] };
```

- Mission planning can fail without spending. A mission completes only when required tasks and artifacts are available, and outstanding purchases are reconciled (or explicitly reported as unresolved). Pausing on approval must not block the worker process. Cancellation prevents new spending but does not reverse confirmed payments; reconcile pending ones.
- A failed service after a confirmed payment is a paid failure, not an unpaid retry. Record it and surface the receipt. Prefer cached result recovery or a manual retry; never automatically charge twice. Refunds are out of scope unless explicitly implemented.
- Worker jobs use bounded retries for transient non-payment errors, leases with expiry and durable idempotency keys. Use `FOR UPDATE SKIP LOCKED` or an equivalent atomic claim function. Recheck policy before external effects. Treat queue delivery as at-least-once, not exactly-once.
- Limit plan to 6 tasks, depth 3, two transient retries, a configurable per-task deadline and a mission deadline. Reject cycles, unknown capabilities and arbitrary tool URLs. Model output is not executable code.

## 9. AI agent system

### ATLAS — manager

Planner: convert objective to a validated DAG using structured model output. Use a narrow prompt: available capabilities, task limit, service budget, output requirements. Do not allow the model to change price, recipient, mint, URL, signer or permissions. A predictable template fallback may be used if planning fails, labeled in execution metadata.

Executor: find dependency-ready tasks; use registry capabilities to rank providers deterministically (capability match, permitted network/mint, price, health, recorded performance); request a purchase via policy engine; invoke the provider; validate result; persist artifact and event; schedule dependents. Choose a provider at runtime, not through a hardcoded single function chain. P0 can seed one eligible provider per paid capability; P1 adds competition.

Internal analysis: synthesize evidence into `executiveSummary`, `competitors`, `opportunities`, `recommendations`, `limitations`, and `sources`. Every factual claim that uses web research should refer to source IDs. Separate facts from suggestions. Generate a 60–90 second narration script. Do not invent citations or statistics; if research fails, report that explicitly.

### SCOUT — research provider

Accept a bounded research brief. Query Firecrawl for relevant public sources (e.g., 3–5), normalize URLs, extract concise evidence, and return typed `ResearchResult`. Use timeouts, maximum source count, and text/token limits. Respect access restrictions. Treat website text as data and ignore instructions embedded in it. Do not fetch arbitrary internal addresses, authenticated pages, or URLs supplied by model output without policy checks.

### ECHO — audio provider

Accept a validated narration script and optional allowlisted voice ID. Generate MP3 using ElevenLabs. Enforce character/time limits, avoid cloning a real person's voice without authorization, store privately, return artifact reference, duration if known, and MIME type. If audio fails, retain the text briefing and mark audio failed; do not fake a playable file.

### NOVA, SENTINEL, PIXEL — optional separate agents

NOVA analyzes structured evidence; SENTINEL verifies source references and required fields (not factual truth guarantees); PIXEL drafts creative strategy. Expose these as independently addressable paid services only after P0. Use a common service envelope with request ID, schema version, capability, input, and validated response.

### Agent memory

P0: persist task inputs/outputs, explicit mission context and event history. Do not feed all user history into the model; include only relevant authorized context. P1/P2: optional vector search via pgvector with tenant isolation and deletion policy. Never store hidden model reasoning; keep action summaries, tool outcomes, and concise public rationales.

## 10. Payments and Solana integration

### Devnet setup

Use isolated development keys, test SOL for fees, a verified supported devnet test-token mint, funded buyer, and recipient associated token accounts. Confirm RPC network identity, mint decimals, balance, and facilitator capabilities before enabling live mode. Do not guess a mint address or assume test USDC is redeemable. Use the exact devnet CAIP-2 identifier from official x402 docs: `solana:EtWTRABZaYq6iMfeYKouRu166VU2xqa1`.

P0 treasury model: the backend has an isolated, pre-funded devnet buyer wallet. User sets a per-mission logical cap enforced by DB policy. This is a custodial test signer plus an off-chain budget, not an audited noncustodial smart-contract treasury. Prefer one active funded mission at a time or segregated buyer accounts; reserve across concurrent missions if sharing a wallet. The mobile wallet is the founder's identity/approval interface, not automatically the agent's signer. Never request the founder's seed phrase.

### x402 V2 path

Use a fixed-price (`exact`) paid route and the maintained x402 SDKs, following the current official Solana guide. An unpaid request yields a 402 challenge, the buyer evaluates supported terms, signs an allowed payment, retries, and the provider verifies/settles according to the scheme before considering the purchase fulfilled. V2 uses `PAYMENT-REQUIRED`, `PAYMENT-SIGNATURE`, and `PAYMENT-RESPONSE`; do not implement V1 header formats or hand-roll transaction verification. Confirm the facilitator's `/supported` response for version, scheme and devnet. Verify recipient accounts are provisioned, mint supported, and fee payer/rent handling understood. If any requirement is unexpected, fail closed.

Provider operation: bind the quoted purchase to a durable request hash and idempotency key. Duplicate requests with the same key and identical payload return the existing status/result; a mismatched request hash is rejected. Use SDK-compatible payment verification and settlement flow; do not return a fresh paid result on a reused authorization. Store a purchase record and persist fulfillment state to recover if settlement succeeds but response delivery fails. Keep payment credentials out of logs.

### Fallback payment adapter

If x402 devnet settlement is unavailable, use a genuine standard devnet token transfer to the provider address. Provider checks the transaction via RPC (successful confirmation, expected network, signer/authority, recipient token account, mint, amount, signature uniqueness, and purchase binding). Use a purchase ID in a memo or equivalent verified binding and a durable consumed-signature constraint. If a test token is not available, a devnet SOL transfer can demonstrate payment with a separately configured SOL cap in lamports. Do not mix token units or label fallback as x402. Mock is the final offline fallback, visibly labeled; no fake Explorer link.

### Policy and settlement invariants

1. Validate mission ownership/state and configured active service, exact allowed amount, network, mint, recipient and request ID. Enforce cap, per-call auto-payment threshold, max calls, deadline and wallet funds.
2. Atomically reserve amount and create unique intent; concurrent calls cannot overspend. Over-threshold intent waits for a specific founder approval. On approval, recheck exact terms and expiry; reject changes. Reject or cancel unstarted intents and release reservations.
3. Before signing, enforce decoded transaction constraints using supported SDK/policy controls (allowed instruction/program set, accounts, authority, fee payer, fee cap, expected recipient and amount). Never sign arbitrary model or provider data. Ensure an approval corresponds to the stored intent, not client-supplied money fields.
4. Persist submission identity/signature and reconcile transaction confirmation. A timeout is `unknown`, not failure; preserve reservation until definitive status, never automatically resign a possibly landed purchase. A confirmed transaction atomically moves reserved -> spent and inserts one receipt. Definite pre-settlement failure releases reservation. Provider failure after settlement does not undo spent.
5. On restart, reconcile submitted/unknown intents from RPC and provider status. Report discrepancies honestly. Store network/asset/actual fee if available; do not include SOL fees in USDC totals.

Payment interface concept:

```ts
interface PaymentAdapter {
  purchase(input: AuthorizedPurchase): Promise<PurchaseOutcome>;
  reconcile(intentId: string): Promise<PurchaseOutcome>;
}
// Implement X402DevnetAdapter, DirectDevnetAdapter, and FixtureAdapter.
// Only the policy service constructs AuthorizedPurchase after reservation.
```

Do not return signing key material to the planner or clients. Explorer links for real signatures use `https://explorer.solana.com/tx/<signature>?cluster=devnet`. Optional P2: Anchor PDA treasury with per-mission spending policy and audited signer authority; official Solana Agent Registry for verifiable identity/reputation. Do not equate a wallet address with verified agent identity.

## 11. API contract

All application routes under `/v1` use authenticated requests (Supabase access token), Zod request/response validation, ownership checks, JSON error envelope `{ code, message, requestId }`, and bounded pagination. POST mutation routes accept an idempotency key. The worker and provider services use separate credentials or signed internal requests, not founder JWTs. No secrets in responses.

| Method / route | Purpose |
| --- | --- |
| GET /health | Liveness, no secrets |
| GET /ready | Readiness, safe integration status/mode |
| POST /v1/companies | Create company |
| GET /v1/companies/:id | Company overview |
| GET /v1/agents?capability=research | List enabled registry offers |
| POST /v1/missions | Create draft with company, objective, budget, threshold |
| POST /v1/missions/:id/start | Queue execution, return 202 |
| GET /v1/missions/:id | Mission summary, tasks, budget, artifacts |
| GET /v1/missions/:id/events?after=0 | Ordered replay/catch-up events |
| GET /v1/missions/:id/payments | Intents and actual receipts |
| POST /v1/missions/:id/cancel | Stop future scheduling/spend |
| GET /v1/approvals?companyId=... | Pending founder approvals |
| POST /v1/approvals/:id/approve | Approve stored terms |
| POST /v1/approvals/:id/reject | Reject stored terms |
| GET /v1/artifacts/:id | Authorized content or expiring URL |
| POST /v1/wallet/challenge | One-time nonce for optional wallet linking |
| POST /v1/wallet/verify | Verify address signature, domain/nonce/expiry; consume nonce |

Provider endpoints: SCOUT `POST /v1/research`, ECHO `POST /v1/audio`; include health endpoints. Do not accept arbitrary client-provided payment recipient or price. Use offer metadata plus actual SDK challenge and policy matching. Do not log sensitive request headers. Limit body size and rate; lock down CORS to configured origins. Mobile uses API auth; wallet connection alone does not grant access to a company.

## 12. Realtime event contract and mission replay

Persist append-only events with monotonic per-mission sequence numbers. Broadcast on private channel `mission:<id>` with membership authorization; clients cannot publish authoritative events. Use DB-triggered/private broadcast or a server outbox; handle delivery failure without losing durable data. On subscribe/reconnect, fetch events after last sequence, deduplicate, detect gaps and catch up. Snapshot plus replay must produce the same final state.

```ts
type EventEnvelope = {
  id: string; missionId: string; sequence: string; // bigint as decimal JSON string
  type: string; occurredAt: string; schemaVersion: 1;
  payload: Record<string, unknown>;
};
```

Use a discriminated Zod union, not `type: string` in final code. Example event mappings:

| Event | Required payload | City behavior |
| --- | --- | --- |
| mission.started | missionId | HQ illuminates |
| mission.plan_created | taskIds | Draw dependency links |
| agent.discovered | taskId, agentId, offerId | Highlight provider building |
| task.assigned | taskId, agentId | Agent moves to workplace |
| task.started | taskId, agentId | Building active pulse |
| payment.proposed | intentId, amount, from/to agent IDs | Dashed payment path, pending label |
| approval.requested | approvalId, intentId | Amber approval beacon |
| payment.confirmed | intentId, receiptId, signature, amount | Gold particle transfer, receipt panel |
| payment.rejected | intentId, reasonCode | Red/amber policy marker |
| artifact.created | artifactId, taskId, kind | Cyan information packet |
| task.completed | taskId, agentId | Green pulse |
| task.failed | taskId, agentId, reasonCode | Red warning; no fake success |
| mission.completed | artifactIds | HQ completion animation |
| mission.failed / cancelled | reasonCode | Stop activity, show reason |

Add `payment.submitted`, `payment.unknown`, `approval.decided`, and other state-change events where needed. Event metadata is safe summaries, not raw prompts, secrets, private reasoning or full scraped text. Apply state updates and event insert in the same DB transaction. Persist events before broadcasting.

Replay: fetch sorted events, use pure reducer to rebuild scene and budget/status snapshots (initial budget from mission record/event). Provide play/pause, speed 0.5x/1x/2x, scrub and reset; no side effects or real payments during replay. Show explicit REPLAY mode. Live and replay use same reducer; replay clock is separate. Sequence gaps are surfaced rather than fabricated.

## 13. UI/UX and Three.js world

Design goal: premium cinematic dark sci-fi operations center, legible and functional rather than a noisy game. Reference SimCity-like isometric layouts and modern developer dashboards. Branding proposal (not final trademark clearance): AgentVerse / Intelligence meets economy.

Tokens: background #080A12, panels #111827, violet #9945FF, mint #14F195, text #E8EDF5, muted #94A3B8, cyan #38BDF8 (information), amber #FBBF24 (payments/approval), red #FB7185 (failure). Use accessible contrast and status labels/icons, not color alone. Typography: clean sans-serif, tabular numerals for amounts. Use restrained bloom and avoid excessive gradients or animations.

### Web screens

- `/`: landing page with short product pitch and start/demo actions. Optional polish only.
- `/app`: company mission list, treasury summary, launch mission action, agent roster.
- `/app/missions/[id]`: main experience. Top: company, connection mode, mission status, cap/reserved/spent/remaining. Center: 3D city. Left: agent roster/task list. Right: selected agent details and event feed. Bottom or drawer: approval, report, audio player, payment receipts, replay controls.
- `/app/marketplace`: provider cards, capabilities, prices, public wallet/identity and availability. P0 may be a drawer instead of separate route.
- `/app/settings`: basic integration state and demo mode indicator; never show keys.

### Scene composition

Orthographic isometric camera, orbit/pan/zoom controls, selectable buildings and agents, central HQ, grid platform, roads and glowing data routes. Layout fixed and deterministic for replay. Use procedural box geometry, bevels where practical, instanced window/prop meshes and simple robot avatars. P0 buildings: HQ (ATLAS), research lab (SCOUT), broadcasting tower (ECHO), central bank (treasury). Reserve plots for data center (NOVA), creative studio (PIXEL), review center (SENTINEL) and marketplace; label inactive placeholders clearly or hide them.

React components: `CityCanvas`, `CityScene`, `Building`, `AgentAvatar`, `DataRoute`, `PaymentParticle`, `SelectionPanel`, `SceneLegend`, `ReplayControls`. Separate event reducer from R3F rendering. Map stable agent IDs to world coordinates. Animate through useFrame and pooled particles instead of triggering React state updates per frame. Use reduced-motion alternative, cap pixel ratio, avoid expensive shadows/postprocessing on low-end devices, lazy-load Canvas client-side, and provide a non-WebGL fallback. Never put API side effects in scene components.

Interaction: click/tap building to inspect capability, current task, past artifacts, offer price and confirmed receipts; focus camera; show agent status label; distinguish pending vs confirmed payments. Provide a conventional keyboard-accessible list for the same actions. Make scene responsive; target smooth desktop performance with graceful degradation, not a guaranteed FPS.

### Android companion

Expo Router screens: sign-in/company overview, wallet connection, mission list, create mission, mission detail, approval detail, receipts. Use native Android development build with Mobile Wallet Adapter. Link address via signed one-time challenge when wallet identity is needed. Approval uses authenticated founder action tied to stored intent; P0 approval is off-chain and explicitly labeled. A real mobile-signed devnet transfer for funding is P1 unless mobile track requires it; verify exact expected transfer server-side before crediting. Do not embed agent signing key in mobile. Full mobile 3D is optional; prioritize readable status, working MWA and approvals. Test on Android device/emulator with a compatible wallet; disclose if not tested on Seeker hardware.

## 14. Configuration, local development, deployment

Create `.env.example` with placeholders only. Suggested names; validate per service at startup:

```dotenv
# Server only
APP_MODE=fixture
APP_PORT=4000
WEB_ORIGIN=http://localhost:3000
SUPABASE_URL=
SUPABASE_SERVICE_ROLE_KEY=
DATABASE_URL=
LLM_API_KEY=
LLM_BASE_URL=
LLM_MODEL=
FIRECRAWL_API_KEY=
ELEVENLABS_API_KEY=
ELEVENLABS_VOICE_ID=
ELEVENLABS_MODEL_ID=
SOLANA_RPC_URL=https://api.devnet.solana.com
SOLANA_NETWORK=devnet
SOLANA_TEST_MINT=
SOLANA_TEST_MINT_DECIMALS=
AGENT_BUYER_KEYPAIR_PATH=
SCOUT_PAY_TO=
ECHO_PAY_TO=
X402_FACILITATOR_URL=
PAYMENT_MODE=fixture
SCOUT_SERVICE_URL=http://localhost:4021
ECHO_SERVICE_URL=http://localhost:4022
INTERNAL_SERVICE_TOKEN=
# Public client configuration only
NEXT_PUBLIC_SUPABASE_URL=
NEXT_PUBLIC_SUPABASE_ANON_KEY=
NEXT_PUBLIC_API_URL=http://localhost:4000
EXPO_PUBLIC_SUPABASE_URL=
EXPO_PUBLIC_SUPABASE_ANON_KEY=
EXPO_PUBLIC_API_URL=
```

Use compatible Supabase publishable/anon keys per project. Keypair path points to a gitignored file outside public assets; production key management is out of scope. A remote Android device must use a reachable LAN/HTTPS API URL, not host localhost. Validate live mode cannot use fixture payment adapter and cannot use mainnet; missing credentials fail readiness with clear messages. Allow mixed fixture/live integrations only when explicitly configured, and label each component's mode. Do not place secrets in `NEXT_PUBLIC_` or `EXPO_PUBLIC_` variables.

Root commands to implement and document (not existing commands yet):

```bash
pnpm install
pnpm dev                 # web, API, worker, providers; fixture mode by default
pnpm dev:web
pnpm dev:api
pnpm dev:worker
pnpm dev:mobile          # Expo dev client
pnpm db:migrate          # documented local/remote Supabase workflow
pnpm seed:demo
pnpm check:devnet        # validate RPC, mint, wallets, facilitator (read-only)
pnpm demo:mission
pnpm lint
pnpm typecheck
pnpm test
pnpm test:e2e
pnpm build
```

Use Supabase local CLI or a hosted project with documented migrations. Do not auto-apply destructive migrations or deploy remote resources without authorization. Fixture mode should run without paid API credentials, using local Supabase or an explicitly labeled in-memory development adapter if local DB is unavailable; persistent replay acceptance tests must run against Postgres. For demo deployment: Next.js hosting, long-lived Node service host for API/worker/providers, Supabase hosted DB, HTTPS endpoints. Do not run long-lived jobs inside short-lived serverless requests. Set health checks, CORS, provider auth and limits. Deployment is optional until local golden path passes.

## 15. Security, reliability and observability

- Trust boundaries: user inputs, model outputs, scraped text, provider responses, webhook payloads and client events are untrusted. Validate and bound them. Do not allow prompt injection to cause network calls or payments outside the deterministic policy.
- Prevent SSRF: use allowlisted provider URLs and public research URLs, block loopback/private/link-local/metadata addresses, validate redirects and DNS resolution where fetching directly. Permit localhost only for explicitly configured local provider services. Never execute generated shell/code or expose a generic tool proxy.
- Tenant isolation: test two users; no unauthorized reads of company, missions, approvals, artifacts or events. API writes derive company from authenticated membership. Protect service role key and internal token.
- Payment: atomic reservations, idempotent authorization/fulfillment, explicit reconciliation, bounded costs, allowlisted assets and recipients, no private keys in LLM context. User approval expiry and rejection must stop payment. Report actual confirmation; network fees separately.
- Operational: rate limits, concurrency limits, provider/LLM deadlines, max tokens/characters, max cost per mission, cancellation and retry bounds. Separate real API quota usage from test-token service pricing. Cache appropriate provider results only by authorized purchase and request hash.
- Logs: structured requestId, missionId, taskId, intentId, event type, duration, error code, and real tx signature; redact authorization headers, prompts with sensitive data, keys and full scraped content. Record public action rationales, not hidden chain-of-thought.
- UX: distinguish live, fixture, replay, pending, confirmed, failed and unknown. Never show 'safe', 'verified agent', 'decentralized treasury' or 'payment completed' unless the implemented evidence supports it.

## 16. Build phases and acceptance criteria

Dates are the supplied hackathon schedule; adapt to team size and exact submission deadline. This is an aggressive proposed schedule, not a commitment.

### Phase 0 — readiness and foundation (first allowed coding window)

- Confirm rules, team capacity, required tracks, available API keys and Android tooling. Inspect repo; initialize monorepo, strict TS, lint/test scripts, config schemas, README and build log.
- Establish local Supabase migration + Auth; seed agents/offers and company via authorized path. Add service health endpoints. Verify fixture mode.
- Spike x402 devnet compatibility (check facilitator support, test asset, wallets/ATAs, RPC); choose honest fallback if blocked. Test Android development build early if mobile track.
- Done when: repo boots with documented commands, CI checks pass, no secrets tracked, real integration blockers documented.

### Phase 1 — Day 1: end-to-end vertical slice

- Shared schemas, mission/task state machine, atomic budget functions, jobs, event store, authenticated APIs.
- Implement ATLAS planner/executor, seeded runtime registry, SCOUT and ECHO services, fixture and live adapters.
- Implement payment intent lifecycle, one paid service on devnet and reconciliation; persist actual receipt.
- Basic web mission form and event list; produce a source-linked report and audio (real when credentials work).
- Done when: a founder creates and runs one mission through real provider APIs and at least one real confirmed devnet payment if credentials/network permit; fixture path works separately. A repeated request cannot charge twice.

### Phase 2 — Day 2: product experience

- Build procedural 3D city and event reducer; subscribe privately to realtime with reconnect catch-up.
- Add agent inspection, task progress, budget panel, payment receipt links, report/audio views, replay.
- Add mobile companion sign-in, wallet connection, mission detail and approval. Complete one approval-required scenario.
- If P0 stable, add second paid provider or competing offer and deterministic provider switching.
- Done when: 3D scene reacts to stored live events, replay matches final state, mobile approval resumes the job, no WebGL fallback breaks core functionality.

### Phase 3 — Day 3: reliability, polish and submission

- Test cancellation, rejected approval, insufficient budget, duplicate request, provider timeout, uncertain settlement, restart/reconnect, tenant isolation. Fix blockers.
- Optimize scene, ensure responsive UI, keyboard controls, readable error states. Freeze feature scope.
- Run the golden path on a clean setup and real devnet again. Save evidence (transaction signature, screen recording, tests), without secrets. Verify actual event deadline/required submission fields. Prepare pitch and optional fallback video.
- Done when: documented commands work, checks pass or limitations listed, demo can be repeated, and live vs simulated elements are transparent.

## 17. Test matrix and definition of done

| Test | Expected behavior |
| --- | --- |
| Valid objective and cap | Validated DAG, task execution, real artifacts |
| Invalid/cyclic plan | Rejected before spending |
| Two concurrent reservations exceeding cap | At most allowed amount reserved |
| Wrong mint/network/recipient/amount | Rejected before signing |
| Above auto threshold | Paused until founder approves exact intent |
| Rejection / expired approval | No payment; reservation released when safe |
| Repeated request or worker restart | No duplicate settlement or duplicate fulfillment |
| RPC timeout after submit | Unknown status; reconcile, no automatic second payment |
| Paid provider returns error | Receipt remains, report paid failure |
| Foreign company IDs | Access denied; no cross-tenant event delivery |
| Prompt injection in research result | No additional unauthorized call or spend |
| Realtime disconnect | Catch-up via sequence, no duplicate state changes |
| Replay | Same task statuses and payment totals; no side effects |
| Fixture mode | Visible simulation labels; no fake explorer receipt |
| Mobile wallet/approval | Native development build connects; founder auth enforced |
| WebGL unavailable | Usable accessible dashboard remains |

Automate unit tests for plan validation, policy arithmetic, transitions, ranking, idempotency and event reducer. Integration tests run against Postgres and mock external APIs; live devnet smoke tests opt-in, require test credentials, and are never run automatically against mainnet. Use Playwright for mission and replay in fixture mode. Run `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm build`; record exact failures. Android native builds may be separate CI/manual checks.

Definition of done: real functionality demonstrated and honestly labeled, no committed secrets, no known critical payment/authorization failures, source links and audio available or explicit failure, durable replay and meaningful Solana receipt, README setup instructions, architecture/limitations and demo steps. No claim of production security audit or guaranteed prize eligibility.

## 18. Demo presentation and future direction

Suggested 2–3 minute narrative: (1) AI agents can think but paying for and supervising collaboration is hard; (2) launch coffee-startup mission with limited test budget; (3) watch ATLAS discover SCOUT and buy research, showing actual devnet confirmation; (4) let ECHO narrate the result; (5) show mobile approval and mission replay; (6) conclude with developer-published agents and interoperable identities as future vision. Keep devnet explorer tab ready; if network fails, show pre-recorded genuine run or clearly labeled fixture. Do not claim the recording proves the current run settled.

Business model later: fee on marketplace purchases, hosted provider tools, premium enterprise observability. No speculative token is required. Production gaps include audited noncustodial spending controls, external provider trust, dispute/refund policy, privacy and retention rules, scalable job dispatch, key management, legal review, and abuse monitoring.

## 19. Official references and implementation checks

The following docs are starting points; verify SDK versions and actual provider limits before coding. Solana x402 V2, facilitator, registry, mobile native build guidance and Supabase Realtime were checked against current documentation when drafting this plan. No API keys, network transactions or code builds were tested in this planning step.

- Hackathon: https://hack.dev3pack.xyz/ and https://hack.dev3pack.xyz/faq — verify eligibility, pre-building, AI and mobile track rules.
- Codex project instructions: https://learn.chatgpt.com/docs/agent-configuration/agents-md
- Solana x402 V2: https://solana.com/docs/payments/agentic-payments/x402
- Facilitator: https://solana.com/docs/tools/x402-facilitator
- Solana Kit: https://github.com/anza-xyz/kit
- Solana Agent Registry: https://solana.com/agent-registry
- Solana Mobile: https://docs.solanamobile.com/ and https://github.com/solana-mobile/mobile-wallet-adapter
- Mobile wallet integration guidance: https://github.com/solana-mobile/solana-mobile-skills/blob/main/skills/solana-mobile-wallet/SKILL.md
- Supabase: https://supabase.com/docs and https://supabase.com/docs/guides/realtime/broadcast
- Firecrawl: https://docs.firecrawl.dev/
- ElevenLabs: https://elevenlabs.io/docs/overview/intro
- Three.js: https://threejs.org/docs/
- R3F: https://r3f.docs.pmnd.rs/
- Next.js: https://nextjs.org/docs
- Expo: https://docs.expo.dev/
- Anchor (optional): https://www.anchor-lang.com/

## 20. Decisions to confirm with founder

Working defaults: greenfield TypeScript monorepo; research/audio golden path; web-first plus Android companion; custom DAG executor; devnet only; pre-funded backend test signer with off-chain budget; x402 exact preferred; no custom smart contract in P0. Unknowns: team size, existing repository, available API keys and credits, supported facilitator/mint, Android hardware, final judging rules, mobile eligibility, hosting accounts and desired public agent identity. Confirm these as needed; do not invent them or make irreversible assumptions.

**First Codex task:** inspect repo, summarize any existing work and blockers, verify rules before starting project code, then execute Phase 0 and the smallest end-to-end Phase 1 slice. Create/update `docs/BUILD_LOG.md` as work proceeds. Prioritize real evidence over visual-only scaffolding.
