# Build log

## 2026-11-25 — Phase 0 started

- Read `AGENTS.md` and `AGENTVERSE_PLAN.md` in full. The provided directory held only these two documents; there was no existing application repository to preserve.
- Initialized a new local Git repository at `/home/yeab/Projects/agentverse` and copied the source documents unchanged.
- Created `milestones.md` with P0 build gates and P1 deferred work.
- Official event site confirms November 27–29, 2026, Best App Overall and Solana Mobile awards. The FAQ page lists questions about prebuilding, open source and AI tools but did not expose answers to the text reader. A third-party snapshot reports prebuilding allowed and open source required; treat this as provisional until the participant dashboard is checked.
- No API credentials, Supabase project, devnet assets, facilitator support or Android hardware have been verified. No payment or provider integration is claimed.
- Scaffolded pnpm workspace manifests, strict TypeScript config, ESLint config, shared Zod contracts and an Express API with `/health` and honest `/ready` endpoints. `parseMissionPlan` rejects unknown dependencies, cycles, plans over six tasks and dependency depth over three.
- Package versions were taken from installed local projects (Next is not scaffolded yet); official package documentation was consulted for stack compatibility. Terminal registry queries timed out. `pnpm install --offline` could not resolve metadata with a writable store, so there is **no lockfile** and no reproducible workspace install yet.
- Temporary, gitignored `node_modules` symlinks to existing local packages allowed checks: `tsc --noEmit -p packages/contracts/tsconfig.json` passed; `tsc --noEmit -p apps/api/tsconfig.json` passed; `vitest run packages/contracts/src/index.test.ts` passed (3 tests); `eslint apps/api/src packages/contracts/src` passed.
- API socket smoke test was blocked by the sandbox (`tsx` IPC listen returned `EPERM`), so endpoint behavior has not been verified over HTTP. `gh auth status` reported an invalid GitHub token, so no private remote repository was created.
- Drafted `supabase/migrations/202611250001_foundation.sql` with profiles, companies, membership, provider metadata, missions and append-only event storage, tenant read policies and explicit client write denial. It is **not applied or verified**: this workspace has no reachable Postgres or Supabase CLI. Payment tables and budget functions remain for the next phase.
- Founder selected “Change the first build scope” in the product interview. Exact new scope is pending; defer user-facing screen and workflow decisions while continuing foundation work. Browser access to the official FAQ was also unavailable, so participant dashboard rules remain unconfirmed.
- Founder then delegated first-build decisions and requested no more questions. Selected a web mission control preview with visibly simulated activity, followed by the live Solana golden path. Created `PRODUCT.md` and `DESIGN.md`; the latter uses a transit-like mission route as the signature visual. The Impeccable concept roll ran in degraded mode because its external service was unreachable; no challenger boards were available.
- Implemented the Next.js web screen, self-hosted Lexend font with OFL notice, fixture event playback, task route, budget input, activity feed, spending and output states, and replay controls. No real provider output or transaction is represented. Added a pure event projection used by the preview and tested replay deduplication and gap handling.
- Final local-package checks: TypeScript passed for contracts, API and web; ESLint passed for all three; Vitest passed 6 tests; `next build --webpack` passed and prerendered `/`. `impeccable detect --json apps/web/app` returned no mechanical findings. A fixture purchase has its own event type and projection, separate from real payment proposals.
- Normal `pnpm install` and `pnpm build` remain unverified because the package registry/cache is inaccessible and no lockfile exists. A Turbopack build using temporary symlinks failed to resolve the externally linked Next package; the web scripts now use supported webpack mode for this environment.
- Visual/browser verification is still open. The browser access host was unavailable, Playwright Chromium and system Chrome/Firefox could not launch under this sandbox, and Next could not bind a local port (`EPERM`). No screenshot or interaction pass is claimed.
- The founder reiterated that implementation choices should continue without questions. Added `@agentverse/payments` with a read-only preflight for exact provider terms, mission asset, cap, call limit, deadline and approval threshold. This is deliberately **not** a reservation or signing authorization. Added `@agentverse/orchestration` with a labeled three-task template and deterministic eligible-provider ranking. Moved the pure replay reducer to `@agentverse/contracts/replay` so the web bundle need not load Zod validation code for visual playback.
- API `/ready` now returns HTTP 503 and `not-ready` while integrations are absent; its fixture payment field says `simulated-only`. Checks after these changes: TypeScript passed for contracts, payments, orchestration, API and web; ESLint passed; Vitest passed 15 tests across four files; `next build --webpack` passed after the replay-module split. HTTP behavior is still untested because local socket binding is blocked.

### Next

November 25–26: planning and integration checks only, per founder direction. See `docs/PREKICKOFF.md`. At the November 27 kickoff, restore package registry access or a writable pnpm cache, produce a lockfile, run the API over HTTP, then establish local Supabase/Auth and the first mission slice. Keep live payment disabled until the network, asset, signer and facilitator are confirmed.

## 2026-11-25 — Pre-kickoff planning hold

- Founder requested planning until November 27. No further feature code was added in this planning pass.
- Created `docs/PREKICKOFF.md` with the demo acceptance path, day-by-day build order, explicit scope cuts and integration checks.
- Rechecked the official event site: dates remain November 27–29, 2026. The text reader still cannot obtain FAQ answers or an exact submission time from the official FAQ.
- Rechecked official Solana x402 V2 and facilitator documentation. The guide documents the devnet CAIP-2 ID and an `exact` public facilitator; the facilitator guide says to verify `/supported` for the exact version, scheme and network before use. AgentVerse has not performed that runtime check or a settlement.

## 2026-11-28 — Timeline extended; M1 reproducible workspace

- Founder reports 5–6 extra days; working deadline is about Dec 3–4, 2026 (exact time still unconfirmed). `milestones.md` was rewritten as M1–M11, worked in order.
- Package registry is reachable now. Removed the borrowed `node_modules` symlinks and ran a real `pnpm install` with pnpm 12.21.0. `pnpm-lock.yaml` is committed. pnpm 12 fails on unapproved build scripts, so `pnpm-workspace.yaml` sets `allowBuilds` (esbuild: true; sharp: false, because its prebuilt binary is used and a from-source build failed).
- Web scripts switched back from `--webpack` to the default Turbopack; the webpack mode only existed to work around the symlinks.
- Root scripts now use `pnpm -r`; added `pnpm check` and `.github/workflows/ci.yml` (frozen install, lint, typecheck, test, build). CI has not run because there is no GitHub remote yet.
- Verified: `pnpm install --frozen-lockfile` ok; `pnpm check` exit 0 (lint, typecheck, 15 tests across 4 packages, `next build`). API over HTTP: `GET /health` → 200, `GET /ready` → 503 `not-ready` in fixture mode. `next dev` served `/` with 200 and the "Simulated preview" label. No browser screenshot taken yet.

## 2026-11-28 — M2 database, auth and tenant isolation

- Added the Supabase CLI (3.4.0, pinned dev dependency; `allowBuilds` permits its install script) and `supabase/config.jsonc` from `supabase init`. The local stack runs in Docker on the default ports (API 54321, Postgres 54322). The pre-existing `paas-postgres` container on 5432 is unaffected.
- New migration `202611280001_execution_and_payments.sql`: tasks, task dependencies (same-mission composite FKs), jobs, payment intents, receipts, approvals, artifacts, provider purchases, API idempotency keys. Payment intents take price, recipient and asset from the stored offer, never from the caller. Fixture intents cannot carry a signature or become `confirmed`; they settle as `simulated` with no receipt.
- Database functions (executable only by the server role): `append_mission_event` (per-mission sequence serialized on the mission row), `reserve_payment` (mission row lock, idempotency key, cap, call limit, deadline, asset and mode checks, approval creation above the auto limit), `fail_payment` (refuses to release `submitted`/`unknown` without a definitive result), `mark_payment_submitted`, `mark_payment_unknown`, `confirm_payment` (signature and exact amount must match; idempotent), `settle_simulated_payment`, `decide_approval` (owner only, expiry-aware), `claim_job` (`FOR UPDATE SKIP LOCKED` with leases). An auth trigger creates profiles.
- RLS: members read their tenant's tasks, intents, receipts, approvals and artifacts through `is_mission_member`; jobs, provider purchases and idempotency keys have no client policies.
- New `@agentverse/db` package (pg 8.23.1): pool, transaction helper and DB error-code mapping.
- Verified: `pnpm db:reset` applies both migrations and the seed from zero. `pnpm test:db` → 11/11 passed (repeated): profile trigger, two-user isolation across 5 tables, client write and function denial, 6 concurrent reservations against a 2.5-call cap → exactly 2 succeed, idempotent reuse and conflict, 20 concurrent events → gap-free sequence 1–20, approval pause/foreign-user denial/rejection release, approval cancellation on failure, fixture settlement without receipt, live recipient/uncertain-settlement/amount-mismatch guards, single job claim across 5 workers. `pnpm check` passes; DB tests skip there without `DATABASE_URL`.
- Limitations: the devnet USDC mint in `seed.sql` is from documentation memory and must be verified on chain in M6. CI does not run the DB tests yet (no Supabase in CI). Supabase Realtime broadcast from events is deferred to M7.

## 2026-11-28 — M3 authenticated mission API

- API restructured into `createApp(deps)` (testable) and `server.ts`. Added request IDs, the `{ code, message, requestId }` error envelope (Zod → 400, DB policy codes → 409, not-found codes → 404), CORS limited to `WEB_ORIGIN` (comma list), a 64 KB body limit and `express-rate-limit` on `/v1`.
- Auth: Supabase access tokens are verified with `jose` against the project JWKS (local Supabase signs with ES256), checking issuer, audience `authenticated` and `role`. Non-members get 404 for every tenant resource, so foreign IDs are not confirmed to exist.
- Idempotency: POST routes require `Idempotency-Key`; same key + same body replays the stored response (`Idempotent-Replayed: true`); a different body → 409 `IDEMPOTENCY_KEY_REUSED`; 5xx releases the key. Known gap: a key whose request crashed mid-flight stays `REQUEST_IN_PROGRESS`; add expiry if this shows up.
- Routes: companies (create/list/get), agents (enabled offers), missions (create/list/get/start/cancel/events/payments), approvals (list pending, approve, reject via `decide_approval`). Budgets are parsed from decimal strings to base units with BigInt (`@agentverse/contracts` `parseDecimalAmount`), capped at 100 tokens, auto limit ≤ cap. Cancel releases only unsubmitted reservations; submitted/unknown payments stay reserved for reconciliation.
- Design change: mission start only queues the `run_mission` job; planning moves to the worker (M4) so model calls never run inside an HTTP request.
- Migration `202611280002_mission_deadline.sql` adds `deadline_minutes`; the absolute deadline is set at start.
- `scripts/with-local-supabase.sh` exports local stack settings from `supabase status`; `pnpm test:db` now runs DB and API integration suites.
- Verified: `pnpm test:db` → db 11/11, api 11/11 (8 integration with real Supabase Auth users and tokens: readiness, 401 envelope, idempotent replay/conflict, exact budget parsing and validation, single start + job + ordered event, cancel, 9 foreign-user 404 checks, owner-only approval). Real server over HTTP with local stack: `/ready` 200, unauthenticated `/v1` → 401 envelope, foreign-origin CORS preflight gets no allow-origin header. Contracts gained money tests (9 total).

## 2026-11-28 — M4 worker, ATLAS and fixture providers

- Contracts: shared event union (`events.ts`, every event type with a typed payload), service request/result schemas (`services.ts`), and the replay reducer now tracks plan, tasks, payments (`simulated` kept separate from `confirmed`) and artifacts.
- Migration `202611280003_worker_support.sql`: one artifact per (task, kind) so retries cannot duplicate output; `claim_job` can be scoped to one mission (used by tests).
- `@agentverse/provider-kit` + `apps/provider-scout` (:4021) + `apps/provider-echo` (:4022): `/health` returns identity and mode; POST requires the internal bearer token (constant-time compare), an `Idempotency-Key` (the payment intent ID) and a valid body, then answers 402 until the database shows a `simulated` fixture intent for that provider. Purchases are durable in `provider_purchases`: a repeat returns the stored result (`purchase-replayed: true`), a different body under the same key → 409. Live mode returns 501 until M5/M6.
- `apps/worker`: claims `run_mission` jobs with a lease and heartbeat; a paused mission (waiting for approval) is requeued without spending an attempt; errors back off and, after max attempts, fail the mission and release unsubmitted reservations. ATLAS (`executor.ts`) runs a step loop: deadline → template plan → approval wait/expiry → ready task. Paid tasks: allowlisted + health-checked registry offers, ranked within remaining budget, `reserve_payment` (idempotency key `intent:<taskId>`), simulated settlement, provider call with purchase key = intent ID. Analysis builds a fixture report through `assertReportCitations` and a narration script.
- `pnpm dev` now starts web, API, worker and both providers; added `dev:worker`, `dev:providers`, API `start`. `.env.example` gained `INTERNAL_SERVICE_TOKEN` (placeholder), provider ports, `PROVIDER_ALLOWLIST`, `WORKER_POLL_MS`.
- Bug found by the smoke run and fixed: `GET /v1/missions/:id/events` ordered by the text alias of `sequence` (1, 10, 11, …, 2). Now orders by the bigint column; API test asserts 12 events in numeric order.
- Verified: `pnpm check` exit 0 (contracts 12, orchestration 5, payments 4, provider-kit 5, scout 1, echo 1, API 3 unit; integration suites skip without DB; `next build` ok). `pnpm test:db` → db 11/11, api 11/11, worker 6/6. Worker integration (real Postgres, real SCOUT/ECHO HTTP servers): golden path (2 simulated intents, no receipts, 4 fixture artifacts, contiguous events that every parse against the contract and replay to `completed` with the right simulated total); lost provider response → retry replays the stored purchase, no second intent; crash mid-mission → expired lease reclaimed by another worker, completes without a second payment; approval pause → approve twice → completes; rejection → mission fails with no spend; budget below every offer → `NO_ELIGIBLE_PROVIDER`, no intent. Process smoke: API, worker, SCOUT and ECHO as separate processes; a real Supabase user created a company and a mission over HTTP, started it, and it reached `completed` (spent 200000 of 1000000 base units, 21 ordered events, 2 `simulated` payments with `receipt: null`).
- Limitations: analysis has no live implementation (live mode fails the task with `LIVE_ANALYSIS_UNAVAILABLE`) until M5; providers return 501 in live mode until M5/M6. Payment for a task is per-task (one provider); there is no provider fallback after a paid call fails. Worker logs are JSON lines on stdout.

### Next

M5 needs `LLM_API_KEY`/`LLM_MODEL`, `FIRECRAWL_API_KEY`, `ELEVENLABS_API_KEY` + voice ID. M6 needs founder approval to generate isolated devnet test wallets, plus on-chain verification of the mint. M7 (web app on the API, Realtime) does not depend on either and can start now.

## 2026-11-28 — M5 live content adapters (keys pending)

- Founder will send keys later; all live code is built and tested against stubbed upstream HTTP. No call to a real LLM, Firecrawl or ElevenLabs has been made yet.
- Docs checked today: Firecrawl search is `POST https://api.firecrawl.dev/v2/search` (Bearer auth, results in `data.web`); ElevenLabs TTS is `POST /v1/text-to-speech/{voice_id}` with `xi-api-key`, default model `eleven_multilingual_v2`, `output_format=mp3_44100_128`. Circle's page confirms devnet USDC mint `4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU`.
- Decision: plain `fetch` adapters with Zod-validated responses instead of the vendor SDKs. Reason: three small endpoints, testable with an injected `fetch`, no extra dependency surface. Revisit if an endpoint needs streaming or pagination.
- New `@agentverse/ai`: OpenAI-compatible chat client (JSON mode, schema validation, one repair turn, provider error bodies never surfaced), model planner (refines brief and focus only), analysis (sources injected from research; citation check).
- Content mode is now separate from payment mode: `ATLAS_MODE`, `SCOUT_MODE`, `ECHO_MODE` (fixture|live). Every artifact records its own mode, so a live report bought with a simulated payment is labeled exactly that. Providers report `mode` (payments) and `contentMode` on `/health`; typed upstream error codes (`RESEARCH_UNAVAILABLE`, `AUDIO_STORAGE_FAILED`, …) pass through to the task.
- Migration `202611290001_audio_storage.sql`: private `mission-audio` bucket (10 MB, audio/mpeg only, no client policies). API: `GET /v1/missions/:id/artifacts`, `GET /v1/missions/:id/artifacts/:artifactId/audio` (member check, path from the stored artifact only).
- Verified: `pnpm check` exit 0; `pnpm test:db` → db 11, api 12, worker 7, provider-echo 4. New: ai 8 (repair, error hiding, template fallback, fixed structure, injection text stays data, unknown/uncited citations rejected), scout 6 (SSRF-style URL rejection list, dedupe, empty result honesty, typed errors), echo storage test (object readable with service key, not anonymously or via public URL), worker live-content test (model planner → Firecrawl stub → cited live report → ElevenLabs stub → MP3 in real local Storage; a fabricated S7 citation fails analysis with only the research payment spent), API audio test (member gets bytes, other tenant 404).
- Limitations: live behaviour of the real APIs (quotas, response variance, voice choice) is unverified until keys arrive. Analysis quality depends on the configured model.

## 2026-11-29 — M6 direct devnet payments (wallet funding pending)

- Packages: `@solana/kit` 8.6.0, `@solana-program/token` 0.18.0, `@solana-program/memo` 0.16.0, `@solana-program/system` 0.16.0 (all released 4+ weeks ago; token/memo/system peer `@solana/kit ^8.5.0`).
- New `@agentverse/solana`: devnet-only RPC (mainnet hostnames refused; genesis hash asserted), keypair loading, ATA derivation, signing of exactly memo(`agentverse:<intentId>`) + TransferChecked built from stored intent terms, signature status with blockhash-expiry proof, and a pure verifier of `getTransaction` jsonParsed output (memo, mint, decimals, destination ATA, amount, authority, and recipient balance delta must all match).
- Worker: `PaymentAdapter` (only component holding the signer). Live flow persists `mark_payment_submitted(signature, lastValidBlockHeight)` before broadcast; broadcast errors are treated as ambiguous; reconciliation runs on every re-entry. Confirmed + verified → `confirm_payment` (receipt + Explorer URL); on-chain error or expired blockhash → `fail_payment(definitive)`; timeout → `unknown` with the reservation kept. Verification mismatch keeps the intent `unknown` for manual review and fails the task.
- Providers in `APP_MODE=live` require `x-payment-signature` and check it with `createDirectDevnetVerifier` against their own `*_PAY_TO`, `SOLANA_TEST_MINT` and registry price; 402 otherwise. Migration `202611290002_devnet_payments.sql`: `tx_last_valid_block_height`, idempotent `mark_payment_submitted`, unique non-fixture `provider_purchases.payment_reference`.
- x402: `PAYMENT_MODE=x402` refuses to start. The x402 packages (2.32.0, `@x402/svm` peer `@solana/kit >=8`) exist, but the Solana x402 guide returned HTTP 429 and no devnet facilitator `/supported` has been verified. Per the plan, the fallback is a verified direct transfer, labeled as such.
- Devnet run: `pnpm setup:devnet` created isolated keypairs (buyer `FGvfTYZn4Xw4HSViLJVCKrutYZzc5LmiqLGBMdUe9P1Y`, scout `CLXsjQ8j3nXqLqAfkxbZz6PRk9NUrp6JEq5EUCDgNBJk`, echo `A8fdmK1ZkJGquJC68Ed4Fgtw4ty4sNrKTR8UrbsRHH2L`) in gitignored `.secrets/devnet/`. `requestAirdrop` on the public RPC returned HTTP 410, so no SOL, mint or token account was created. `pnpm check:devnet` → devnet genesis ok, USDC mint `4zMMC9…DncDU` is an SPL mint with 6 decimals (matches Circle's docs); buyer balance and recipient token accounts FAIL (unfunded).
- Verified: `pnpm check` exit 0 (solana 10 new); `pnpm test:db` → db 11, api 12, worker 11 (4 new live-payment tests with a fake chain), echo 4.
- Not yet proven: a real devnet transfer and provider-side RPC verification against a real transaction.

## 2026-11-28 — M7 web app on the real API

- Pages: `/` sign-in/sign-up (Supabase Auth, email + password), `/missions` (company setup, mission form, recent missions, pending approvals), `/missions/[id]` (budget, tasks, payments with approve/reject, cited report, audio briefing, event log), `/demo` (the earlier offline fixture preview, unchanged).
- The browser uses the Supabase anon key only for auth and Realtime. All data comes through the API with the user's bearer token. Every POST sends one Idempotency-Key per user intent, reused on retry.
- Events: catch-up from `GET /events?after=` is the source of truth, applied through the shared `applyMissionEvent` reducer after `missionEventSchema` validation. Invalid events are counted and never applied. Duplicates are ignored, and a gap holds later events back. Migration `202611290003_realtime_events.sql` adds `mission_events` to `supabase_realtime`. An insert notification (RLS-filtered) only triggers a fetch. A 4 s poll runs when Realtime is down, and a 16 s safety poll when it is up.
- States: one chip vocabulary (`components/state-chip.tsx`). Simulated is dashed grey, fixture amber, pending/approval yellow, confirmed green, unknown orange, failed red, live blue. The Explorer link appears only for `confirmed` payments with a stored receipt. Submitted/unknown signatures read "not confirmed; do not treat as paid". `direct-devnet` is labeled "direct devnet transfer (not x402)". Report recommendations with `basis: suggestion` are tagged "ATLAS suggestion, not sourced". Source links render only for http(s), with `rel="noopener noreferrer nofollow"`.
- API: `GET /v1/agents/directory` (id, slug, name, role) so events can show agent names, including ATLAS.
- Build fix: Turbopack could not resolve the `./x.js` → `x.ts` specifiers in `@agentverse/contracts`. That package now imports `./x.ts`, and `allowImportingTsExtensions` is set in the base tsconfig. All packages are `noEmit` and run through tsx/vitest, so nothing else changed.
- Root `.env` is loaded by `next.config.ts` (`@next/env`). `NEXT_PUBLIC_SUPABASE_URL`/`NEXT_PUBLIC_SUPABASE_ANON_KEY` fall back to `SUPABASE_URL`/`SUPABASE_ANON_KEY`.
- Verified:
  - `pnpm check` exit 0.
  - `pnpm test:db`: db 11, api 12 (directory assertion added), worker 11, echo 4.
  - `pnpm test:e2e` passed. This is Playwright 1.65.0, headless Chromium 1254, against real local Supabase, API, worker, SCOUT, ECHO and `next start`. The run signs up, creates a company, creates a mission with auto-approve below the price, checks that Realtime connects, starts the mission, approves two payments and reaches `completed`. It also checks:
    - two `simulated` chips, no Explorer links, and fixture labels on the report and audio
    - event sequence 1..n with no gaps
    - a reload rebuilds the same event count
- Limitations: no password reset or magic link. Company switching exists, but there are no member invites. Audio loads as a blob through the API, with no streaming or range requests. `/missions` refreshes every 10 s rather than via Realtime.

## 2026-11-28 — M8 3D city and replay

- Packages: `three` 0.187.0, `@react-three/fiber` 9.8.2 (peer react >=19 <19.4), `@react-three/drei` 10.7.9, `@types/three` 0.187.0. All were published 4+ weeks ago. `vitest` 4.1.11 was added to web for pure-module tests.
- Route: `/missions/[id]/city` (linked as "Open city" from mission detail).
- The layout is a fixed diamond:
  - ATLAS HQ at the center
  - SCOUT Lab on the left
  - ECHO Tower on the right
  - Treasury at the front
- Placeholder plots for future agents are hidden, not faked.
- Separation of concerns:
  - `lib/city/model.ts` derives a scene model from the shared `MissionView`. It covers building states, payment visuals, data packets, dependency links, the approval beacon, focus and sequence gap.
  - `lib/city/replay.ts` (`viewAt`) rebuilds a view from the first n stored events with `applyMissionEvent`.
  - R3F components only render the model. They make no fetches and have no side effects.
- Visual rules:
  - Buildings carry an identity accent; their state is shown by the ground ring and a text label.
  - Payment arcs run treasury → provider:
    - pending/approval: amber dashed
    - simulated: grey dashed with a wireframe marker
    - unknown: orange dashed
    - failed: rose
  - Only `confirmed` animates gold particles. Every arc has a text tag (state · amount), so color is never the only cue.
  - Cyan packets travel provider → HQ while running and rest at HQ afterwards. An amber beacon shows over the treasury while approval is pending.
- Replay is a separate clock: a cursor over stored events, 900 ms/step ÷ speed (0.5x/1x/2x). It has play/pause, reset, and a range scrub that also works with the keyboard. It is labeled with a REPLAY chip and never calls the API. Budget figures in the header come from the replayed view (pending/confirmed/simulated).
- Performance and accessibility:
  - `next/dynamic` loads the Canvas client-side only, and `dpr` is capped at 1.75.
  - No shadows or postprocessing.
  - Animation runs in `useFrame` on refs.
  - `prefers-reduced-motion` stops pulses and particles and switches to `frameloop="demand"`.
  - A WebGL check falls back to a message.
  - The keyboard-accessible building list is always present and drives the same selection.
- Bug found and worked around: the first drei `<Html>` portal rendered empty under React 19.2, so the ATLAS label was missing. Labels are now a DOM overlay; a `useFrame` projector writes `transform` to refs each frame without React state.
- Verified:
  - `pnpm check` exit 0 (web model tests 6: replay equals live delivery with duplicates/reordering; purity/clamping; approval beacon; confirmed vs simulated; failure without fake success; gap holds state).
  - `pnpm test:e2e` passed, extended to cover the city:
    - all four buildings `done` live
    - treasury selection shows 2 simulated payments
    - Replay → Reset gives `0 / n` with HQ idle
    - keyboard End → `n / n` with HQ done, then Home
    - 2x play reaches `n / n` with all buildings `done`
    - no page errors
  - Headless Chromium rendered WebGL. The screenshot was checked by eye.
- Limitations: no camera focus animation on selection. Labels can overlap at extreme zoom or rotation. Replay steps evenly rather than using recorded timing. On mobile widths the city is a fixed-height panel.

## 2026-11-28 — M10 reliability, docs (live run pending)

- **Bug found by a new test:** the worker kept writing `task.completed`/`artifact.created` after a founder cancelled during a paid call.
  - Cause: progress transactions did not check mission state.
  - Fix: `withActiveMission` in `apps/worker/src/executor.ts` locks the mission row first (same lock order as `cancelMission`) and skips progress writes once the mission is terminal. Payment reconciliation is not gated.
  - Cancellation logic moved into `@agentverse/db` `cancelMission`, used by the API route and by tests. It fails open intents with `MISSION_CANCELLED`, cancels jobs and tasks, and appends `mission.cancelled`.
- **New worker integration tests:**
  - expired approval (no payment, reservation released, `APPROVAL_EXPIRED`)
  - cancel while a paid call is in flight (no further purchases; `mission.cancelled` is the last event)
  - provider error after payment (payment kept, `TASK_FAILED`, `RESEARCH_UNAVAILABLE`)
  - prompt injection in research results (no extra calls, purchases or spend; only allowlisted origins contacted)
- **New E2E test** (`apps/web/e2e/no-webgl-mobile.spec.ts`): 390×844 viewport with WebGL contexts disabled.
  - The fallback message and all four buildings show `done`.
  - No horizontal overflow.
  - Keyboard-only replay works: Enter on Replay, then Home/End on the scrubber.
  - No page errors.
- **UI fixes from the phone screenshot:**
  - The end-of-replay control now says "Play again", so there are no longer two "Replay" buttons.
  - The no-WebGL box shrinks to its message instead of filling a screen.
- **Plan §17 test matrix.** Covered by automated tests: plan validation and cycles; concurrent reservations; wrong terms; approval threshold; reject/expire; duplicate request and worker restart; RPC timeout → unknown; paid provider error; tenant isolation; prompt injection; replay equivalence; fixture labels; WebGL off. Realtime disconnect is covered by the reducer's duplicate/gap tests plus poll catch-up, but has no disconnect E2E. Not covered: mobile wallet (M9 deferred).
- **Docs:** `docs/ARCHITECTURE.md`, `docs/DEMO.md` and `docs/SECURITY.md` added. The README was rewritten; it was still describing M4.
- **Pending for M10 exit:** a live devnet + content run with real signatures and a recording (needs keys and a funded buyer), and confirmation of the submission rules and open-source requirement.
