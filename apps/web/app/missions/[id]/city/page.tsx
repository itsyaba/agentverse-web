'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { paymentTotals } from '@agentverse/contracts/replay';
import { AppShell } from '../../../../components/app-shell';
import { CityCanvas } from '../../../../components/city/CityCanvas';
import { CityList, SceneLegend, SelectionPanel } from '../../../../components/city/CityPanels';
import { ReplayControls } from '../../../../components/city/ReplayControls';
import { StateChip, missionChip, statusText } from '../../../../components/state-chip';
import { apiGet } from '../../../../lib/api';
import { buildCityModel, type Plot } from '../../../../lib/city/model';
import { REPLAY_STEP_MS, viewAt, type ReplaySpeed } from '../../../../lib/city/replay';
import { describeEvent } from '../../../../lib/event-labels';
import { money, time } from '../../../../lib/format';
import type { DirectoryAgent, MissionDetail } from '../../../../lib/types';
import { useMissionEvents } from '../../../../lib/use-mission-events';

function CityScreen({ missionId }: { missionId: string }) {
  const [detail, setDetail] = useState<MissionDetail | null>(null);
  const [agents, setAgents] = useState<DirectoryAgent[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<Plot | null>(null);
  const [mode, setMode] = useState<'live' | 'replay'>('live');
  const [cursor, setCursor] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState<ReplaySpeed>(1);

  const load = useCallback(() => {
    apiGet<MissionDetail>(`/v1/missions/${missionId}`).then((d) => { setDetail(d); setError(null); }, (caught: unknown) => setError(caught instanceof Error ? caught.message : 'Failed to load'));
  }, [missionId]);
  const feed = useMissionEvents(missionId, load);
  useEffect(() => {
    load();
    apiGet<{ agents: DirectoryAgent[] }>('/v1/agents/directory').then(({ agents: list }) => setAgents(list), () => undefined);
  }, [load]);

  // Separate replay clock: advances a cursor over stored events; no API calls.
  const total = feed.events.length;
  useEffect(() => {
    if (mode !== 'replay' || !playing) return;
    if (cursor >= total) { setPlaying(false); return; }
    const timer = setTimeout(() => setCursor((value) => Math.min(value + 1, total)), REPLAY_STEP_MS / speed);
    return () => clearTimeout(timer);
  }, [mode, playing, cursor, total, speed]);

  const slugById = useMemo(() => new Map(agents.map((agent) => [agent.id, agent.slug])), [agents]);
  const idBySlug = useMemo(() => new Map(agents.map((agent) => [agent.slug, agent.id])), [agents]);
  const name = (id: string | null) => (id && agents.find((agent) => agent.id === id)?.name) ?? (id ? 'agent' : 'ATLAS');
  const shownEvents = mode === 'replay' ? feed.events.slice(0, cursor) : feed.events;
  const view = useMemo(() => (mode === 'replay' ? viewAt(feed.events, cursor) : feed.view), [mode, feed.events, feed.view, cursor]);
  const model = useMemo(() => buildCityModel(view, slugById, shownEvents.at(-1)), [view, slugById, shownEvents]);

  if (error && !detail) return <p className="error" role="alert">{error}</p>;
  if (!detail) return <p className="muted" role="status">Loading city…</p>;
  const { mission } = detail;
  const decimals = mission.budget.asset.decimals;
  const totals = paymentTotals(view);

  return (
    <>
      <div className="city-head">
        <div className="stack-sm">
          <p className="page-head__path"><Link href={`/missions/${missionId}`}>← Mission</Link></p>
          <h1 className="objective">{mission.objective}</h1>
          <div className="row">
            {mode === 'replay' ? <StateChip kind="replay" label={`Replay · ${speed}x`} /> : <StateChip kind={mission.mode === 'live' ? 'live' : 'fixture'} />}
            <StateChip kind={missionChip(view.status)} label={statusText(view.status)} />
            {model.failureCode && <span className="error small">{model.failureCode}</span>}
            {model.sequenceGap && <span className="error small">Event gap — later events held back</span>}
          </div>
        </div>
        <dl className="city-budget">
          <div><dt>Cap</dt><dd>{money(mission.budget.capBaseUnits, decimals)}</dd></div>
          <div><dt>Pending</dt><dd>{money(totals.pending, decimals)}</dd></div>
          <div><dt>Confirmed</dt><dd>{money(totals.confirmed, decimals)}</dd></div>
          <div><dt>Simulated</dt><dd>{money(totals.simulated, decimals)}</dd></div>
        </dl>
      </div>

      <div className="city-mode row">
        <button type="button" className={`button ${mode === 'live' ? 'button--primary' : 'button--quiet'}`} onClick={() => { setMode('live'); setPlaying(false); }}>Live</button>
        <button type="button" className={`button ${mode === 'replay' ? 'button--primary' : 'button--quiet'}`} disabled={total === 0}
          onClick={() => { setMode('replay'); setCursor(0); setPlaying(true); }}>Replay</button>
        {mode === 'replay' && (
          <ReplayControls cursor={cursor} total={total} playing={playing} speed={speed}
            onPlay={() => { if (cursor >= total) setCursor(0); setPlaying(true); }} onPause={() => setPlaying(false)}
            onSpeed={setSpeed} onSeek={(value) => { setPlaying(false); setCursor(value); }} onReset={() => { setPlaying(false); setCursor(0); }} />
        )}
      </div>

      <div className="city-layout">
        <aside className="panel pad stack">
          <h2>Buildings</h2>
          <CityList model={model} selected={selected} onSelect={setSelected} />
          <SceneLegend />
        </aside>
        <CityCanvas model={model} selected={selected} onSelect={setSelected} />
        <aside className="stack-lg">
          <section className="panel pad"><SelectionPanel plot={selected} view={view} model={model} payments={detail.payments} agentIdBySlug={idBySlug} name={name} /></section>
          <section className="activity">
            <div className="activity__heading"><div><h2>Events</h2><p>{mode === 'replay' ? 'Replaying stored events' : 'Live'}</p></div><span className="activity__count">{shownEvents.length}</span></div>
            <ol className="activity__list feed" data-testid="city-feed">
              {[...shownEvents].reverse().slice(0, 40).map((event) => {
                const described = describeEvent(event, name);
                return (
                  <li key={event.id} className="activity-event">
                    <span className={`activity-event__mark activity-event__mark--${described.tone}`} />
                    <div><span className="activity-event__seq">#{event.sequence} · {time(event.occurredAt)}</span><strong>{described.title}</strong></div>
                  </li>
                );
              })}
            </ol>
          </section>
        </aside>
      </div>
    </>
  );
}

export default function CityPage() {
  const params = useParams<{ id: string }>();
  return (
    <AppShell crumb={<><Link href="/missions">Missions</Link><span>/</span><Link href={`/missions/${params.id}`}>Mission</Link><span>/</span><strong>City</strong></>}>
      {() => <CityScreen missionId={params.id} />}
    </AppShell>
  );
}
