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
