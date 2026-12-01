# Public replay page — design (short)

Date: 2026-12-01 · Target: Silicon Valley Buildathon (submit by Dec 15, 2026)

## Why

Buildathon judges should be able to try the project from a link ("accessible project links", "someone else can try it"). Today AgentVerse needs Docker, local Supabase and five processes. A public page that replays one real, recorded live mission gives judges a one-click way in, with real results and no backend, cost or abuse risk.

## Goals

- One public URL that shows one real live mission: the 3D city with replay controls, the event log, the cited report with source links, the audio briefing, budget totals and payment receipts with Explorer links.
- Uses the code that already exists: `viewAt` / `applyMissionEvent`, `buildCityModel`, `CityCanvas`, `ReplayControls`, `CityPanels` and the report, audio and receipt pieces from mission detail.
- Labeled honestly: a "Recorded run · <date>" chip, plus a note saying that starting new missions needs the local setup (link to the repo and DEMO.md).

## Non-goals

- Judges starting their own missions. That would need hosting the API, worker, agents and database (option B, rejected).
- Mobile wallet (M9 stays deferred).

## Anti-goals

- Presenting fixture or stub output as live. If a part of the run was not live (for example, the devnet payment could not be funded), the page says so in the same way the app already labels simulated payments.
- Publishing secrets, user emails, user or company IDs, or private storage URLs.

## Approaches considered

- **A. Video only:** cheapest, but judges can't click anything.
- **B. Fully hosted app:** judges run their own missions, but it takes days, costs money, and public runs would have to stay fixture-only to protect API credits.
- **C. Static replay of a real run (picked by the founder):** reuses the replay code, is cheap to host, and shows real results.

## Design

1. **Live run (prerequisite).**
   - Founder: fund the buyer `FGvfTYZn4Xw4HSViLJVCKrutYZzc5LmiqLGBMdUe9P1Y` with devnet SOL at faucet.solana.com.
   - Builder:
     - fill in `LLM_MODEL`, `ELEVENLABS_VOICE_ID` and the local Supabase keys
     - run `pnpm setup:devnet`, `pnpm devnet:register` and `pnpm check:devnet`
     - run one live mission (the coffee-delivery mission from DEMO.md)
     - record the signatures in BUILD_LOG
   - If the payment can't be funded in time, run live content with fixture payments, and label them that way.
2. **Export script.**
   - `pnpm export:showcase <missionId>` reads the mission detail, ordered events, agent directory, report artifact and audio. It uses the local database or service role, server-side only.
   - It strips user and company identifiers and emails, then writes:
     - `apps/web/public/showcase/mission.json`, with a schema version and `recordedAt`
     - `apps/web/public/showcase/briefing.mp3`
   - Both files are committed.
   - The script checks the events with the existing contracts (Zod) and fails on a sequence gap.
3. **`/showcase` route** in the existing Next app. It fetches `/showcase/mission.json` and needs no auth or API.
   - It opens in replay mode at `0 / n` with Play visible.
   - Below the city it shows the report, audio, receipts and event log.
   - The data-loading part of the city page is pulled out so `/missions/[id]/city` and `/showcase` share the same rendering.
4. **Deploy to Vercel** with `NEXT_PUBLIC_SHOWCASE_ONLY=1`.
   - `/` redirects to `/showcase`.
   - Sign-in and mission routes show "This runs locally — see the repository" instead of failing against a missing API.
   - The local app stays unchanged when the flag is unset.
5. **Tests.**
   - A Playwright test on `/showcase`: replay reaches `n / n` with all buildings done, the report sources are links, the audio element loads, it works without WebGL at phone width, and there are no page errors.
   - A unit test for the export scrubber: no email or UUID of a user or company in the output.

## Left to the builder

The exact layout below the city, the chip wording, and the Vercel project settings (monorepo root `apps/web`, pnpm workspace build).

## Later (separate steps, not in this design)

- The demo video.
- The Devpost write-up: credits, AI-assistance disclosure, the Dev3pack origin, and "how testing shaped the build" from BUILD_LOG.
- Making the GitHub repository public. This needs the founder's OK.
