import type { MissionEvent } from '@agentverse/contracts';
import { applyMissionEvent, initialMissionView, type MissionView } from '@agentverse/contracts/replay';

/** Rebuild the view from the first `count` stored events with the same reducer used live. Pure. */
export function viewAt(events: readonly MissionEvent[], count: number): MissionView {
  let view = initialMissionView;
  for (const event of events.slice(0, Math.max(0, Math.min(count, events.length)))) view = applyMissionEvent(view, event);
  return view;
}

export const REPLAY_SPEEDS = [0.5, 1, 2] as const;
export type ReplaySpeed = (typeof REPLAY_SPEEDS)[number];
/** Milliseconds between replayed events at 1x. The replay clock is independent of wall-clock event times. */
export const REPLAY_STEP_MS = 900;
