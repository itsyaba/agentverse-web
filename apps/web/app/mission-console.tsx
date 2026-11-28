'use client';

import { useEffect, useMemo, useState, type FormEvent, type ReactNode } from 'react';
import {
  applyMissionEvent,
  initialMissionView,
  paymentTotals,
  taskByKey,
  type MissionEvent,
  type MissionView,
} from '@agentverse/contracts/replay';
import { formatBaseUnits } from '@agentverse/contracts/money';

/** Collapse detailed task states into the three states the route shows. */
function stageState(view: MissionView, key: string): 'queued' | 'running' | 'completed' {
  const status = taskByKey(view, key)?.status;
  if (status === 'completed') return 'completed';
  if (status === 'discovering' || status === 'awaiting_payment' || status === 'running' || status === 'validating') return 'running';
  return 'queued';
}

const missionId = '00000000-0000-4000-8000-000000000001';
const network = 'solana:EtWTRABZaYq6iMfeYKouRu166VU2xqa1' as const;
const baseEvent = {
  missionId,
  occurredAt: '2026-11-25T00:00:00.000Z',
  schemaVersion: 1 as const,
};

const fixtureAmount = { network, mint: 'fixture-credit', decimals: 2, baseUnits: '10' };

const fixtureEvents: MissionEvent[] = [
  { ...baseEvent, id: '00000000-0000-4000-8000-000000000101', sequence: '1', type: 'mission.started', payload: { missionId } },
  { ...baseEvent, id: '00000000-0000-4000-8000-000000000102', sequence: '2', type: 'mission.plan_created', payload: { planner: 'template', tasks: [{ taskId: 'research', key: 'research', capability: 'research', dependsOn: [] }, { taskId: 'analysis', key: 'analysis', capability: 'analysis', dependsOn: ['research'] }, { taskId: 'audio', key: 'audio', capability: 'audio', dependsOn: ['analysis'] }] } },
  { ...baseEvent, id: '00000000-0000-4000-8000-000000000103', sequence: '3', type: 'agent.discovered', payload: { taskId: 'research', agentId: 'scout', offerId: 'fixture-offer-research' } },
  { ...baseEvent, id: '00000000-0000-4000-8000-000000000104', sequence: '4', type: 'payment.proposed', payload: { intentId: 'fixture-research', taskId: 'research', toAgentId: 'scout', protocol: 'fixture', amount: fixtureAmount } },
  { ...baseEvent, id: '00000000-0000-4000-8000-000000000105', sequence: '5', type: 'payment.simulated', payload: { intentId: 'fixture-research', amount: fixtureAmount } },
  { ...baseEvent, id: '00000000-0000-4000-8000-000000000106', sequence: '6', type: 'task.started', payload: { taskId: 'research', agentId: 'scout' } },
  { ...baseEvent, id: '00000000-0000-4000-8000-000000000107', sequence: '7', type: 'task.completed', payload: { taskId: 'research', agentId: 'scout' } },
  { ...baseEvent, id: '00000000-0000-4000-8000-000000000108', sequence: '8', type: 'task.started', payload: { taskId: 'analysis', agentId: 'atlas' } },
  { ...baseEvent, id: '00000000-0000-4000-8000-000000000109', sequence: '9', type: 'artifact.created', payload: { artifactId: 'fixture-outline', taskId: 'analysis', kind: 'report', mode: 'fixture' } },
  { ...baseEvent, id: '00000000-0000-4000-8000-000000000110', sequence: '10', type: 'task.completed', payload: { taskId: 'analysis', agentId: 'atlas' } },
  { ...baseEvent, id: '00000000-0000-4000-8000-000000000111', sequence: '11', type: 'task.started', payload: { taskId: 'audio', agentId: 'echo' } },
  { ...baseEvent, id: '00000000-0000-4000-8000-000000000112', sequence: '12', type: 'task.completed', payload: { taskId: 'audio', agentId: 'echo' } },
  { ...baseEvent, id: '00000000-0000-4000-8000-000000000113', sequence: '13', type: 'mission.completed', payload: { artifactIds: ['fixture-outline'] } },
];

const eventText: Record<MissionEvent['type'], string> = {
  'mission.started': 'Mission simulation started',
  'mission.plan_created': 'Task plan created',
  'agent.discovered': 'Provider discovered',
  'task.assigned': 'Task assigned',
  'task.started': 'Agent began work',
  'task.completed': 'Task step completed',
  'task.failed': 'Task failed',
  'payment.proposed': 'Purchase proposed',
  'approval.requested': 'Approval requested',
  'approval.decided': 'Approval decided',
  'payment.simulated': 'Service purchase simulated',
  'payment.submitted': 'Payment submitted',
  'payment.unknown': 'Payment status unknown',
  'payment.confirmed': 'Payment confirmed on chain',
  'payment.rejected': 'Payment rejected',
  'payment.failed': 'Payment failed',
  'artifact.created': 'Outline preview created',
  'mission.completed': 'Simulation complete',
  'mission.failed': 'Mission failed',
  'mission.cancelled': 'Mission cancelled',
};

type IconName = 'orbit' | 'grid' | 'agents' | 'receipt' | 'settings' | 'arrow' | 'play' | 'pause' | 'reset' | 'chevron' | 'check' | 'info';

function Icon({ name, size = 18 }: { name: IconName; size?: number }) {
  const paths: Record<IconName, ReactNode> = {
    orbit: <><circle cx="12" cy="12" r="8.5" /><circle cx="12" cy="12" r="2.2" /><path d="M3.8 12h3.1m10.2 0h3.1M12 3.8v3.1m0 10.2v3.1" /></>,
    grid: <><rect x="3.5" y="3.5" width="7" height="7" rx="1.4" /><rect x="13.5" y="3.5" width="7" height="7" rx="1.4" /><rect x="3.5" y="13.5" width="7" height="7" rx="1.4" /><rect x="13.5" y="13.5" width="7" height="7" rx="1.4" /></>,
    agents: <><circle cx="12" cy="7.5" r="3" /><path d="M5.5 20v-1.2a6.5 6.5 0 0 1 13 0V20M4 8.5l-2 2m18-2 2 2" /></>,
    receipt: <><path d="M6 3.5h12v17l-3-1.7-3 1.7-3-1.7-3 1.7zM9 9h6M9 13h6" /></>,
    settings: <><circle cx="12" cy="12" r="3" /><path d="M12 2.5v2m0 15v2M2.5 12h2m15 0h2M5.3 5.3l1.4 1.4m10.6 10.6 1.4 1.4m0-13.4-1.4 1.4M6.7 17.3l-1.4 1.4" /></>,
    arrow: <><path d="M4 12h15m-6-6 6 6-6 6" /></>,
    play: <path d="m8 5 11 7-11 7z" />,
    pause: <><path d="M8 5v14M16 5v14" /></>,
    reset: <><path d="M4 10a8 8 0 1 1 1.5 6.5M4 4v6h6" /></>,
    chevron: <path d="m9 6 6 6-6 6" />,
    check: <path d="m5 12 4 4L19 6" />,
    info: <><circle cx="12" cy="12" r="9" /><path d="M12 11v5m0-8h.01" /></>,
  };
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{paths[name]}</svg>;
}

function Stage({ label, subtitle, state, index, service }: { label: string; subtitle: string; state: 'queued' | 'running' | 'completed'; index: number; service: string }) {
  return (
    <li className={`stage stage--${state}`}>
      <span className="stage__track" aria-hidden="true" />
      <span className="stage__node" aria-hidden="true">{state === 'completed' ? <Icon name="check" size={15} /> : index}</span>
      <span className="stage__body"><strong>{label}</strong><span>{subtitle}</span></span>
      <span className="stage__service">{service}</span>
      <span className="stage__status">{state}</span>
    </li>
  );
}

export function MissionConsole() {
  const [objective, setObjective] = useState('Research the coffee delivery market in Addis Ababa and prepare a short audio briefing.');
  const [budget, setBudget] = useState('5.00');
  const [launched, setLaunched] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [eventCount, setEventCount] = useState(0);
  const [activeNav, setActiveNav] = useState('Mission');

  useEffect(() => {
    if (!playing || eventCount >= fixtureEvents.length) return;
    const timer = window.setTimeout(() => setEventCount((count) => count + 1), 850);
    return () => window.clearTimeout(timer);
  }, [playing, eventCount]);

  const events = fixtureEvents.slice(0, eventCount);
  const view = useMemo(() => events.reduce(applyMissionEvent, initialMissionView), [eventCount]);
  const done = eventCount === fixtureEvents.length;
  const started = launched && eventCount > 0;
  const budgetAmount = Number(budget) || 0;

  function launch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!objective.trim() || budgetAmount < 0.1) return;
    setLaunched(true);
    setEventCount(0);
    setPlaying(true);
  }

  function replay() {
    setLaunched(true);
    setEventCount(0);
    setPlaying(true);
  }

  const stages = [
    { label: 'Mission plan', subtitle: 'Define scope and spending limit', service: 'ATLAS', state: started ? 'completed' : 'queued' },
    { label: 'Market research', subtitle: 'Discover and brief a research agent', service: 'SCOUT', state: stageState(view, 'research') },
    { label: 'Synthesis', subtitle: 'Turn evidence into a clear report', service: 'ATLAS', state: stageState(view, 'analysis') },
    { label: 'Audio briefing', subtitle: 'Narrate the approved summary', service: 'ECHO', state: stageState(view, 'audio') },
  ] as const;

  return (
    <div className="shell">
      <aside className="sidebar" aria-label="Primary navigation">
        <div className="brand"><span className="brand__mark"><Icon name="orbit" size={22} /></span><span>Agent<span className="brand__light">Verse</span></span></div>
        <div className="sidebar__section">Workspace</div>
        <nav className="nav">
          {([['Mission', 'grid'], ['Agents', 'agents'], ['Receipts', 'receipt'], ['Settings', 'settings']] as const).map(([label, icon]) => (
            <button type="button" key={label} className={`nav__item ${activeNav === label ? 'nav__item--active' : ''}`} onClick={() => setActiveNav(label)} aria-current={activeNav === label ? 'page' : undefined}>
              <Icon name={icon} /><span>{label}</span>{label === 'Mission' && <span className="nav__count">1</span>}
            </button>
          ))}
        </nav>
        <div className="sidebar__bottom"><span className="sidebar__live" />Local preview <span className="sidebar__version">v0.1</span></div>
      </aside>

      <main className="main">
        <header className="topbar">
          <div className="breadcrumb">Workspace <Icon name="chevron" size={13} /> <strong>{activeNav}</strong></div>
          <div className="topbar__right"><span className="mode-dot" /> Fixture mode <span className="topbar__divider" /> Devnet only</div>
        </header>

        {activeNav !== 'Mission' ? (
          <section className="alternate-view">
            <div className="alternate-view__icon"><Icon name={activeNav === 'Agents' ? 'agents' : activeNav === 'Receipts' ? 'receipt' : 'settings'} size={30} /></div>
            <h1>{activeNav}</h1>
            <p>{activeNav === 'Agents' ? 'Provider profiles will appear here after the registry is connected.' : activeNav === 'Receipts' ? 'Verified devnet receipts will appear here after a real settlement. Fixture activity creates none.' : 'Integration status and preferences will appear here as the live stack comes online.'}</p>
            <button type="button" className="button button--quiet" onClick={() => setActiveNav('Mission')}>Return to mission <Icon name="arrow" size={16} /></button>
          </section>
        ) : (
          <div className="content">
            <div className="page-head">
              <div><p className="page-head__path">AgentVerse / Company 01</p><h1>Mission control</h1><p className="page-head__sub">Give ATLAS an objective. Follow every agent handoff and spending decision.</p></div>
              <div className="preview-badge"><span className="preview-badge__pulse" /> Simulated preview</div>
            </div>

            <div className="notice" role="status"><span className="notice__symbol"><Icon name="info" size={17} /></span><div><strong>This is a local simulation.</strong> Agent work, payments and outputs shown here are fixtures. No provider was called and no Solana transaction was sent.</div></div>

            <div className="workspace-grid">
              <div className="workspace-main">
                <section className="panel mission-setup" aria-labelledby="new-mission-title">
                  <div className="panel__heading"><div><h2 id="new-mission-title">New mission</h2><p>Set the objective and a maximum service budget.</p></div><span className="panel__id">Draft / 001</span></div>
                  <form onSubmit={launch}>
                    <label htmlFor="objective">Objective</label>
                    <textarea id="objective" value={objective} maxLength={4000} onChange={(event) => setObjective(event.target.value)} rows={3} required />
                    <div className="form-bottom"><div className="budget-input"><label htmlFor="budget">Service budget</label><div className="budget-input__field"><Icon name="receipt" size={16} /><input id="budget" type="number" min="0.10" max="100" step="0.01" value={budget} onChange={(event) => setBudget(event.target.value)} required /><span>fixture credits</span></div></div><button className="button button--primary" type="submit"><Icon name="play" size={15} /> {launched ? 'Run again' : 'Run simulation'}</button></div>
                  </form>
                </section>

                <section className="panel route-panel" aria-labelledby="mission-route-title">
                  <div className="panel__heading"><div><h2 id="mission-route-title">Mission route</h2><p>Each stop is a recorded step in this fixture.</p></div><span className={`status-pill ${done ? 'status-pill--done' : started ? 'status-pill--active' : ''}`}>{done ? 'Simulation complete' : started ? 'In progress' : 'Ready'}</span></div>
                  <ol className="route-list">{stages.map((stage, index) => <Stage key={stage.label} {...stage} index={index + 1} />)}</ol>
                  <div className="route-footer"><span><span className="legend-dot legend-dot--mint" /> Completed</span><span><span className="legend-dot legend-dot--violet" /> Active</span><span><span className="legend-dot legend-dot--quiet" /> Queued</span></div>
                </section>

                <div className="detail-grid">
                  <section className="panel detail-panel" aria-labelledby="output-title"><div className="panel__heading"><div><h2 id="output-title">Output</h2><p>Artifacts and evidence</p></div><span className="detail-icon detail-icon--cyan"><Icon name="grid" size={16} /></span></div>{view.artifacts.length ? <div className="artifact"><strong>Outline preview</strong><p>Fixture only. Connect Firecrawl to produce a source-linked report. No research claims are generated in this preview.</p><span>SIMULATED ARTIFACT</span></div> : <div className="empty-state"><span className="empty-state__line" /><p>Run the mission to see the output state.</p></div>}</section>
                  <section className="panel detail-panel" aria-labelledby="payment-title"><div className="panel__heading"><div><h2 id="payment-title">Spending</h2><p>Service purchase state</p></div><span className="detail-icon detail-icon--amber"><Icon name="receipt" size={16} /></span></div><div className="spend-row"><span>Budget cap</span><strong>{budgetAmount.toFixed(2)} <small>fixture credits</small></strong></div><div className="spend-row"><span>Confirmed on chain</span><strong>0.00</strong></div><div className="spend-row"><span>Simulated in preview</span><strong className="amber">{formatBaseUnits(paymentTotals(view).simulated, fixtureAmount.decimals)}</strong></div><p className="payment-note">No wallet, settlement or receipt is attached to fixture events.</p></section>
                </div>
              </div>

              <aside className="activity" aria-label="Mission activity">
                <div className="activity__heading"><div><h2>Activity</h2><p>Ordered event stream</p></div><span className="activity__count">{eventCount.toString().padStart(2, '0')}</span></div>
                <div className="activity__list">{events.length ? [...events].reverse().map((event) => <div className="activity-event" key={event.id}><span className={`activity-event__mark activity-event__mark--${event.type.startsWith('payment') ? 'amber' : event.type.startsWith('artifact') ? 'cyan' : event.type.endsWith('completed') ? 'mint' : 'violet'}`} /><div><span className="activity-event__seq">Event {event.sequence.padStart(2, '0')}</span><strong>{eventText[event.type]}</strong><span className="activity-event__meta">Simulated · {event.type}</span></div></div>) : <div className="activity-empty"><span className="activity-empty__orbit"><Icon name="orbit" size={26} /></span><strong>Nothing recorded yet</strong><p>Run the simulation to see how an agent mission unfolds.</p></div>}</div>
                <div className="playback"><div className="playback__title"><strong>Replay controls</strong><span>Fixture only</span></div><div className="playback__buttons"><button type="button" onClick={replay} disabled={!launched} aria-label="Replay from start"><Icon name="reset" size={17} /></button><button type="button" onClick={() => setPlaying((value) => !value)} disabled={!launched || done} aria-label={playing ? 'Pause replay' : 'Play replay'}><Icon name={playing ? 'pause' : 'play'} size={17} /></button><button type="button" onClick={() => { setPlaying(false); setEventCount((count) => Math.min(fixtureEvents.length, count + 1)); }} disabled={!launched || done} aria-label="Next event"><Icon name="arrow" size={17} /></button></div><div className="playback__progress" role="progressbar" aria-valuenow={eventCount} aria-valuemin={0} aria-valuemax={fixtureEvents.length} aria-label="Replay progress"><span style={{ width: `${eventCount / fixtureEvents.length * 100}%` }} /></div></div>
              </aside>
            </div>
            <footer className="footer">AgentVerse preview <span>·</span> Persistent events, real providers and devnet settlement are next.</footer>
          </div>
        )}
      </main>
    </div>
  );
}
