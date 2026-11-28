'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { missionEventSchema, type MissionEvent } from '@agentverse/contracts';
import { applyMissionEvent, initialMissionView, type MissionView } from '@agentverse/contracts/replay';
import { apiGet } from './api';
import { supabase } from './supabase';

type EventsPage = { events: unknown[]; nextAfter: string; hasMore: boolean };
export type FeedState = {
  view: MissionView;
  events: MissionEvent[];
  /** IDs of events that failed schema validation. They are shown as a warning, never applied. */
  rejected: string[];
  realtime: 'connecting' | 'subscribed' | 'polling';
  error: string | null;
};

const TERMINAL = new Set(['completed', 'failed', 'cancelled']);

/**
 * Catch-up from the API is the source of truth; a Realtime insert is only a hint to fetch.
 * Events go through the same pure reducer used for replay. Duplicates are ignored; a gap
 * triggers a re-fetch from the last applied sequence instead of guessing.
 */
export function useMissionEvents(missionId: string, onChange?: () => void): FeedState & { sync: () => void } {
  const [state, setState] = useState<FeedState>({ view: initialMissionView, events: [], rejected: [], realtime: 'connecting', error: null });
  const stateRef = useRef(state);
  stateRef.current = state;
  const syncing = useRef(false);
  const again = useRef(false);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  const sync = useCallback(async () => {
    if (syncing.current) { again.current = true; return; }
    syncing.current = true;
    try {
      do {
        again.current = false;
        let after = stateRef.current.view.lastSequence;
        let changed = false;
        for (let page = 0; page < 20; page += 1) {
          const body = await apiGet<EventsPage>(`/v1/missions/${missionId}/events?after=${after}&limit=200`);
          let { view, events, rejected } = stateRef.current;
          for (const raw of body.events) {
            const parsed = missionEventSchema.safeParse(raw);
            if (!parsed.success) {
              const rawId = (raw as { id?: unknown } | null)?.id;
              const key = typeof rawId === 'string' ? rawId : JSON.stringify(raw).slice(0, 80);
              if (!rejected.includes(key)) rejected = [...rejected, key];
              continue;
            }
            const next = applyMissionEvent(view, parsed.data);
            if (next !== view && next.lastSequence !== view.lastSequence) events = [...events, parsed.data];
            view = next;
          }
          changed ||= view.lastSequence !== stateRef.current.view.lastSequence;
          stateRef.current = { ...stateRef.current, view, events, rejected, error: null };
          setState(stateRef.current);
          // A rejected event leaves a gap; stop instead of skipping past it.
          if (!body.hasMore || view.sequenceGap || view.lastSequence === after) break;
          after = view.lastSequence;
        }
        if (changed) onChangeRef.current?.();
      } while (again.current);
    } catch (error) {
      stateRef.current = { ...stateRef.current, error: error instanceof Error ? error.message : 'Event sync failed' };
      setState(stateRef.current);
    } finally {
      syncing.current = false;
    }
  }, [missionId]);

  useEffect(() => {
    void sync();
    const client = supabase();
    const channel = client
      .channel(`mission-events:${missionId}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'mission_events', filter: `mission_id=eq.${missionId}` }, () => { void sync(); })
      .subscribe((status) => {
        const realtime = status === 'SUBSCRIBED' ? 'subscribed' : status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED' ? 'polling' : 'connecting';
        stateRef.current = { ...stateRef.current, realtime };
        setState(stateRef.current);
        // Anything inserted before the subscription was ready is caught up here.
        if (status === 'SUBSCRIBED') void sync();
      });
    // Fallback poll: frequent without Realtime, rare as a safety net with it.
    let tick = 0;
    const timer = setInterval(() => {
      tick += 1;
      if (TERMINAL.has(stateRef.current.view.status)) return;
      if (stateRef.current.realtime !== 'subscribed' || tick % 4 === 0) void sync();
    }, 4_000);
    return () => { clearInterval(timer); void client.removeChannel(channel); };
  }, [missionId, sync]);

  return { ...state, sync: () => { void sync(); } };
}
