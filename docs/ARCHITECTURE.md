# Architecture

AgentVerse is a pnpm workspace in strict TypeScript. One mission moves through: founder request → API → Postgres job → worker (ATLAS) → paid provider calls (SCOUT, ECHO) → artifacts and events → web dashboard and 3D city.

```
 Browser (Next.js 16, R3F city)
   │  Supabase Auth (anon key: sign-in + Realtime hints only)
   │  Bearer token + Idempotency-Key
   ▼
 apps/api (Express, :4000) ──── Postgres (Supabase) ◄──── apps/worker (durable job loop, ATLAS)
                                  │  missions, tasks, payment_intents,        │
                                  │  mission_events (sequenced), artifacts,    │  allowlisted HTTP +
                                  │  jobs (leased), provider_purchases         │  payment proof
                                  ▼                                            ▼
                         Realtime INSERT hint ──► browser       apps/provider-scout (:4021, Firecrawl)
                                                                apps/provider-echo  (:4022, ElevenLabs)
                                                                        │
                                                         Solana devnet (verified transfers)
```

## Packages

| Package | Responsibility |
| --- | --- |
| `@agentverse/contracts` | Zod schemas for API, events, services and plans; exact base-unit money; the pure `applyMissionEvent` reducer (`./replay`). |
| `@agentverse/db` | Postgres helpers: transactions, job leasing, mission cancellation. Budget and payment state changes are SQL functions (`reserve_payment`, `fail_payment`, `confirm_payment`, `mark_payment_submitted`, …). |
| `@agentverse/orchestration` | Plan validation (bounded DAG, no cycles), offer filtering and ranking, readiness, fixture report. |
| `@agentverse/payments` | Deterministic payment policy: exact quote, recipient, asset, cap, call count, expiry and auto-approval limit. |
| `@agentverse/ai` | OpenAI-compatible planner and analyst with schema repair, citation validation, and template fallback. |
| `@agentverse/solana` | Devnet-only RPC guard, transfer construction from stored intent terms, signature status, transaction verifier. |
| `@agentverse/provider-kit` | Shared provider server: service-token auth, purchase keys, 402 handling, direct-devnet payment verifier. |

## Execution model

- **Jobs.** `POST /v1/missions/:id/start` queues one job. The worker leases jobs (`for update skip locked`). An expired lease is reclaimed after a crash, and every step is idempotent, so a restart repeats nothing that was already paid.
- **ATLAS** validates a plan, discovers providers in the registry at runtime, and checks price and capability against policy. It reserves the budget atomically, then buys. The LLM only proposes text; it never chooses recipients, amounts or keys.
- **Payments.**
  - Each purchase is a `payment_intent`, and its terms are fixed when it is reserved.
  - `fixture` mode settles as `simulated` (no chain).
  - `direct-devnet` signs memo + `TransferChecked`, built only from the stored terms. It persists the signature before broadcast, then confirms only after a parsed transaction matches memo, mint, decimals, recipient, amount and payer.
  - A timeout becomes `unknown`: the reservation is kept and reconciled later, with no second payment.
  - x402 is disabled until a devnet facilitator is verified.
- **Approvals.** A quote above the founder's auto-approve limit pauses the mission until the founder approves or rejects that exact intent. Unanswered approvals expire, and the reservation is released.
- **Cancellation** locks the mission row, fails every open intent, and cancels queued jobs and tasks. Worker progress writes lock the mission row in the same order and do nothing once it is terminal. As a result, `mission.cancelled` is the last progress event; only payment reconciliation continues.

## Events, live view and replay

- Every state change appends a row to `mission_events` with a gap-free per-mission sequence, in the same transaction as the change. Events are persisted before anyone is told.
- The browser treats a Realtime INSERT only as a hint to fetch `GET /v1/missions/:id/events?after=n`. It validates each event with the shared schema and applies it through `applyMissionEvent`. Duplicates are ignored, and a gap holds later events back. Without Realtime, a 4 s poll takes over.
- The city (`apps/web/lib/city/model.ts`) is a pure function of the reduced view. Replay (`viewAt(events, n)`) runs the same reducer over the first n stored events. It never calls the API and has no side effects.

## States

Payments: `proposed → reserved → (awaiting_approval →) authorized → submitted → confirmed | unknown | failed`, or `simulated` in fixture mode. The UI gives each state its own chip and text. An Explorer link appears only for `confirmed` with a stored receipt.
