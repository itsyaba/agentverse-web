# AgentVerse pre-kickoff plan

Planning window: November 25–26, 2026. Feature implementation resumes at the November 27 hackathon kickoff. The code already committed is an early foundation and a clearly simulated web preview; it is not evidence of a working live mission.

## Product bet

Build one repeatable research-to-audio mission for a founder. The founder enters an objective and a small test-token cap. ATLAS picks SCOUT from a trusted registry, purchases research under a server-enforced budget, turns cited evidence into a short report, asks ECHO for narration, and shows the recorded steps and receipts. The city and replay make this process inspectable.

**Primary entry:** Best App Overall on Solana. **Mobile entry:** pursue only if Android development build, wallet connection and a real approval flow work early enough to verify. A web golden path takes priority over a partial mobile track.

## Definition of a credible demo

1. A founder creates a company and mission through authenticated routes.
2. A bounded plan is persisted. The worker discovers a provider from stored offers and records every state transition before broadcasting it.
3. A service request gets one idempotent intent and an atomic budget reservation. At least one service payment settles on Solana devnet and is confirmed from chain/RPC before a receipt appears.
4. SCOUT returns real, source-linked research; ATLAS produces a report that only cites returned source IDs. ECHO returns a playable MP3 or its failure is explicit.
5. The browser shows the result, actual spend and receipt. Replay reaches the same state from persisted events. The fixture path is visibly separate.

The demo is **not** complete if the only payment or provider output is simulated, even if the interface looks finished.

## Build order on November 27

| Order | Work | Gate before moving on |
| --- | --- | --- |
| 1 | Confirm participant dashboard rules and exact deadline; establish package registry, lockfile, local/hosted Supabase and browser testing | Clean install, migrations, lint, typecheck, tests and web build run from README |
| 2 | Authenticated company/mission API, tasks, jobs and ordered event store | Two-user isolation and create/start/read fixture mission work |
| 3 | Durable worker with template planner, registry selection and fixture SCOUT/ECHO | One fixture mission finishes after a restart without duplicate work |
| 4 | Firecrawl and ElevenLabs live adapters with bounded inputs and validated outputs | Real report sources and playable audio, or explicit provider failure |
| 5 | Atomic payment intent, approval and reconciliation; x402 V2 if compatible | One verified devnet settlement tied to a request, duplicate cannot charge twice |
| 6 | Connect web mission view to the real API | Founder can run and inspect the golden path without developer tools |

Do not build the 3D city before steps 1–3 work. A direct devnet transfer is an acceptable fallback only if x402 cannot settle and the transfer is verified; it must be labeled as a direct transfer.

## November 28–29

**November 28:** Build the procedural Three.js city from persisted events; connect private Realtime catch-up; add inspection, receipts, report/audio and replay. Test desktop/mobile widths and non-WebGL fallback. Attempt Android companion only if the web path and Android tooling are healthy.

**November 29:** Freeze features. Test concurrent budgets, tenant isolation, provider timeouts, unknown settlement, cancellation, duplicate delivery, replay gaps and restart behavior. Run the demo from a clean setup, preserve a real devnet signature and screen recording, verify submission rules, and submit with truthful limitations.

## Scope cuts if time runs short

1. Drop Android and the mobile award attempt before weakening web settlement or tenant isolation.
2. Drop ECHO as a paid service; keep audio as a provider result only if ElevenLabs works. Preserve one genuinely paid service and a useful report.
3. Drop elaborate 3D effects; keep a simple procedural city and the accessible event list.
4. Drop competing providers, separate NOVA/SENTINEL/PIXEL workers, reputation, voice commands and marketplace expansion entirely.

Never cut atomic budget enforcement, idempotency, chain confirmation, source integrity, tenant isolation or the visible simulated/live distinction.

## Integration checks at kickoff

| Dependency | Check | Fallback / consequence |
| --- | --- | --- |
| Hackathon dashboard | Prebuilding, AI tool, team, open-source and mobile rules; exact deadline and submission fields | Keep repository private during planning; make it public before submission if required |
| Package registry | `pnpm install`, committed `pnpm-lock.yaml`, clean build | Use the current source and local checks only until access works; do not claim reproducible setup |
| Supabase | Dedicated project or local CLI, Auth, migration test and two-user RLS test | Fixture preview remains local; live mission claim blocked |
| Firecrawl | Valid test key, quota and public-source retrieval | Explicit research failure/fixture; no invented citations |
| ElevenLabs | Valid key, voice ID, quota and MP3 output | Keep text report, label audio unavailable |
| Solana devnet | RPC genesis/network, funded isolated buyer, recipient accounts, mint and decimals | No live payment claim until verified |
| x402 facilitator | `/supported` reports V2 `exact` on devnet for chosen asset; run a small end-to-end settlement | Verified direct devnet transfer fallback, labeled separately; no automatic retry of unknown settlement |
| Browser/Android | Actual desktop and phone browser run; Android dev build plus wallet if mobile track | Document untested platforms and remove mobile claim |
| GitHub | Reauthenticate `gh` before creating private remote; verify visibility | Keep local commits and do not claim a remote exists |

The [Solana x402 V2 guide](https://solana.com/developers/docs/payments/agentic-payments/x402) currently documents the devnet CAIP-2 ID, an `exact` public facilitator and a devnet USDC example. Its [facilitator guide](https://solana.com/developers/docs/tools/x402-facilitator) requires checking `/supported` for the exact version, scheme and network. These are documentation findings, not a verified AgentVerse settlement.

## Current baseline and known limits

- Local commits: `28684ed` foundation, `639ecac` web preview, `33f0933` planning/payment contracts.
- The web preview compiles and is honest about simulation. Contracts, orchestration, payment preflight and API config have 15 passing tests using locally linked packages.
- No pnpm lockfile, running HTTP smoke test, browser screenshot, applied Supabase migration, live provider output or devnet signature exists yet.
- The participant FAQ exposes question headings but not answer text to the available reader; do not infer eligibility from that page alone.
