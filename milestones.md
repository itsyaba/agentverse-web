# AgentVerse milestones

Status: **in progress**. This tracker turns [AGENTVERSE_PLAN.md](AGENTVERSE_PLAN.md) into milestones that are worked **one at a time, in order**. Each milestone has an exit gate. Do not start the next one until the gate passes, or until its blockers are written down here and in [docs/BUILD_LOG.md](docs/BUILD_LOG.md).

**Timeline (updated Nov 28, 2026):** the founder reports 5–6 extra days beyond the original Nov 29 end, so the working deadline is about **Dec 3–4, 2026**. Confirm the exact submission time in the participant dashboard. The golden path stays the priority: mission → discovery → paid service → useful result → live city → receipt → replay.

Legend: `[x]` done and verified · `[ ]` open · **Blocked:** needs something from the founder.

---

## M1 — Reproducible workspace (Nov 28) — ✅ done

- [x] Replace the borrowed `node_modules` symlinks with a real `pnpm install` and commit `pnpm-lock.yaml`.
- [x] `pnpm lint`, `pnpm typecheck`, `pnpm test` and `pnpm build` pass from the repository root.
- [x] Shared ESLint/TS config works for every workspace package.
- [x] The API boots over HTTP: `GET /health` returns 200 and `GET /ready` returns an honest 503 in fixture mode.
- [x] The web preview boots with `pnpm dev:web` and renders.
- [x] CI workflow (GitHub Actions) runs lint, typecheck, test and build.
- [x] README setup steps match the commands that actually work.

**Exit:** a fresh clone installs from the lockfile and passes every check.

## M2 — Database, auth and tenant isolation (Nov 28–29) — ✅ done

- [x] Local Supabase (CLI 3.4.0 pinned + Docker) with `pnpm db:start`, `pnpm db:stop`, `pnpm db:reset` and `pnpm db:migrate`.
- [x] Complete schema: profiles, companies, members, agents, service offers, missions, tasks, task dependencies, jobs, payment intents, receipts, approvals, artifacts, mission events, provider purchases.
- [x] Database functions: atomic budget reserve/release/settle, append-event with per-mission sequence, job claim with `FOR UPDATE SKIP LOCKED`.
- [x] RLS: members read their own company data; no client writes to payment, budget or event fields.
- [x] Seed public SCOUT/ECHO agents and offers (`supabase/seed.sql`, applied by `pnpm db:reset`). A demo founder/company seed moves to M3, where companies are created through the API.
- [x] Integration tests against Postgres (`pnpm test:db`, 11 tests): two-user isolation, concurrent reservations cannot exceed the cap, event sequence ordering.

**Exit:** migrations apply cleanly from zero, and the isolation and budget tests pass against a real Postgres.

## M3 — Authenticated mission API (Nov 28) — ✅ done

- [x] Supabase JWT auth middleware, JSON error envelope `{ code, message, requestId }`, request IDs, body limits, CORS and rate limiting.
- [x] Idempotency-key handling on POST routes.
- [x] Routes (plus `GET /v1/companies`, `GET /v1/missions?companyId=`, `GET /v1/approvals`, `POST /v1/approvals/:id/approve|reject`): `POST /v1/companies`, `GET /v1/companies/:id`, `GET /v1/agents`, `POST /v1/missions`, `POST /v1/missions/:id/start`, `GET /v1/missions/:id`, `GET /v1/missions/:id/events`, `GET /v1/missions/:id/payments`, `POST /v1/missions/:id/cancel`.
- [x] Mission start moves draft → planning, sets the deadline, queues one `run_mission` job and appends `mission.started` in one transaction. Planning itself (tasks, `mission.plan_created`) runs in the worker (M4), so model calls never happen inside an HTTP request.
- [x] API integration tests, including access by a foreign user.

**Exit:** an authenticated founder creates a company and mission, starts it, and reads its ordered events. A second user cannot see any of it.

## M4 — Worker, ATLAS and fixture providers (Nov 28) — ✅ done

- [x] Durable worker process (`pnpm dev:worker`) with leased job claims (`FOR UPDATE SKIP LOCKED`), a lease heartbeat, bounded backoff retries and recovery of jobs whose lease expired.
- [x] ATLAS executor: template plan, dependency-ready tasks, runtime registry discovery with allowlist + health/identity check, deterministic ranking within the remaining budget, atomic reservation, result validation, artifact and event persistence.
- [x] SCOUT (`POST /v1/research`) and ECHO (`POST /v1/audio`) as separate HTTP services with `/health`, internal bearer auth, 402 until a matching simulated payment exists, and durable idempotent purchases keyed by the payment intent ID.
- [x] Fixture adapters for research, analysis (report + narration script), audio and payment, all labeled as simulated (`example.com` sources, `audio: null`, `simulated` payments without receipts).
- [x] `pnpm dev` starts web, API, worker and both providers together.

**Exit (met):** a fixture mission runs end to end through real HTTP services (API → worker → SCOUT/ECHO as separate processes), survives a worker crash without duplicate payment, and every step is a persisted, contiguous event.

## M5 — Live AI, research and audio (Nov 28) — 🟡 code done, live run waits for keys

- [x] LLM planner (OpenAI-compatible JSON mode + Zod validation + one repair) that only refines the research brief and analysis focus; task structure, providers, prices and permissions stay in code. Labeled template fallback.
- [x] ATLAS analysis: model-written report whose sources come from the research result; any unknown source id or uncited "source" recommendation fails the task (`ANALYSIS_INVALID`). 60–90 second narration script.
- [x] SCOUT live research via Firecrawl v2 `/v2/search`: timeouts, max 5 sources, public-URL validation (no IP literals, local hosts or credentials), dedupe, cleaned excerpts passed as data.
- [x] ECHO live audio via ElevenLabs `/v1/text-to-speech/{voice}` → 128 kbps MP3, MP3 signature check, 2500-char limit, private `mission-audio` bucket; API streams it to members only.
- [ ] Live run with real keys (`ATLAS_MODE=live`, `SCOUT_MODE=live`, `ECHO_MODE=live`). **Needs** `LLM_API_KEY`/`LLM_BASE_URL`/`LLM_MODEL`, `FIRECRAWL_API_KEY`, `ELEVENLABS_API_KEY`/`ELEVENLABS_VOICE_ID`.

**Exit:** a live mission returns real, source-linked research and playable audio, or an explicit failure. No invented citations. Verified so far with stubbed upstream APIs only (real worker, provider HTTP, Postgres and Storage).

## M6 — Solana devnet payments (Nov 29) — 🟡 code done, real transfer waits for a funded wallet

- [x] `pnpm check:devnet` (read-only): RPC genesis, mint owner/decimals, buyer SOL and token balance, recipient token accounts, facilitator `/supported` when configured. Verified on devnet: the Circle USDC mint exists with 6 decimals.
- [x] `pnpm setup:devnet`: isolated test keypairs in gitignored `.secrets/devnet/`, optional valueless 6-decimal test mint, recipient token accounts. `pnpm devnet:register` writes recipient wallets and test-mint offers to the registry.
- [x] Payment intent lifecycle with Solana Kit: atomic reservation → (approval) → sign memo+TransferChecked from stored terms → persist signature and blockhash expiry → broadcast → confirm → verify on chain → receipt. Timeout → `unknown`, reservation kept, never re-signed; expiry or on-chain error → definitive failure and release.
- [x] Providers verify the transfer themselves (own wallet, own price, memo bound to the purchase key); one payment reference per purchase.
- [ ] x402 V2 `exact`: disabled. No facilitator `/supported` response for devnet has been verified yet; live payments are labeled `direct-devnet` (a verified transfer, not x402).
- [x] Tests: verifier rejects wrong memo/mint/recipient/amount/payer/balance delta; fake-chain lifecycle (confirmed receipts, timeout → unknown → reconcile without re-signing, expiry → release, provider refuses unpaid/foreign payment).
- [ ] Real confirmed devnet payment with Explorer link. **Blocked:** RPC airdrop returns HTTP 410; the buyer `FGvfTYZn4Xw4HSViLJVCKrutYZzc5LmiqLGBMdUe9P1Y` needs devnet SOL (faucet.solana.com) and devnet USDC (faucet.circle.com), or SOL only and `pnpm setup:devnet` creates a test token.

**Exit:** at least one real, confirmed devnet payment is tied to a specific service request, with an Explorer link and a stored receipt.

## M7 — Web app on the real API (Dec 1–2) ✅

- [x] Supabase Auth sign-in, company setup, mission list and mission form.
- [x] Mission detail: tasks, budget (cap/reserved/spent/remaining), event feed, report with source links, audio player, receipts, approvals.
- [x] Private Realtime subscription with ordered catch-up, dedupe and gap detection.
- [x] Live, fixture, replay, pending, confirmed, failed and unknown states are visually distinct.
- [x] Playwright golden-path test in fixture mode.

**Exit:** a founder runs and inspects the whole golden path in the browser without developer tools.

## M8 — 3D city and replay (Dec 2) ✅

- [x] Procedural isometric city in R3F: HQ (ATLAS), lab (SCOUT), broadcast tower (ECHO), bank (treasury).
- [x] Event → scene mapping through the same pure reducer used for status and replay.
- [x] Selection panels, payment particles (pending vs confirmed), data routes and status labels.
- [x] Replay controls: play/pause, 0.5x/1x/2x, scrub, reset; explicit REPLAY mode with no side effects.
- [x] Reduced motion, capped pixel ratio, lazy-loaded Canvas and a non-WebGL fallback.

**Exit:** the city reacts to live stored events, and replay reaches the same final state.

## M9 — Android companion (Dec 2–3, optional mobile track) — ⏸ deferred

- [ ] Expo Android development build with Mobile Wallet Adapter.
- [ ] Sign-in, mission list/detail, approval detail with stored-intent approve/reject, receipts.
- [ ] Wallet linking via signed one-time challenge.

**Exit:** a mobile approval resumes a paused mission on a real Android device or emulator. If skipped, the README says so.

**Status:** deferred until the track requirements are confirmed. The README states it. The Android SDK, the `Tigu_Pixel` AVD and the solana-mobile `expo-kit-minimal` template (Expo SDK 58, `@wallet-ui/react-native-kit`) were checked and are ready to use.

## M10 — Reliability, polish and submission (Dec 3–4) — 🟡 code done; live run and submission pending

- [x] Test the matrix in plan §17: cancellation, rejected/expired approval, insufficient budget, duplicate request, provider timeout, uncertain settlement, restart/reconnect, tenant isolation, prompt injection, WebGL off.
- [x] Responsive layouts, keyboard access and readable error states on real browser sizes.
- [ ] Clean-setup fixture run and live devnet run; save real signatures and a screen recording (no secrets).
- [x] `docs/ARCHITECTURE.md`, `docs/DEMO.md`, `docs/SECURITY.md`; README limitations.
- [ ] Confirm submission fields and open-source requirement; publish the repository if required.

**Exit:** a repeatable demo whose claims match the evidence.

## M11 — P1 expansion (only after M1–M10)

- [ ] Competing research offer and one real provider switch.
- [ ] Separate NOVA/SENTINEL paid services; marketplace profiles and earned performance.

P2 items in the plan stay post-hackathon. No custom token, unrestricted tools or mainnet settlement.

---

## Founder inputs needed (work continues around these)

| Needed for | Item |
| --- | --- |
| M5 | LLM provider key, base URL and model; Firecrawl key; ElevenLabs key and voice ID |
| M6 | OK to generate an isolated devnet buyer keypair and request devnet SOL; choice of test token (devnet USDC via faucet) |
| M9 | Android device or emulator plus a devnet-capable wallet app |
| M10 | Exact submission deadline and rules from the participant dashboard; GitHub remote |

## Earlier work (Nov 25)

Foundation commits `28684ed`, `639ecac`, `33f0933`: Zod contracts with plan validation, replay reducer, template planner and offer ranking, read-only payment preflight, Express `/health`/`/ready`, simulated web mission control preview and a draft (unapplied) Supabase migration.
