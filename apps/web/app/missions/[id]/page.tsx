'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';
import { paymentTotals } from '@agentverse/contracts/replay';
import { reportSchema, audioResultSchema, researchResultSchema } from '@agentverse/contracts';
import { AppShell } from '../../../components/app-shell';
import { StateChip, missionChip, paymentChip, statusText, taskChip } from '../../../components/state-chip';
import { ApiRequestError, apiBlob, apiGet, apiPost, newIdempotencyKey } from '../../../lib/api';
import { describeEvent } from '../../../lib/event-labels';
import { assetLabel, money, safeHref, shortSig, time } from '../../../lib/format';
import type { Artifact, DirectoryAgent, MissionDetail, Payment } from '../../../lib/types';
import { useMissionEvents } from '../../../lib/use-mission-events';

const errorText = (error: unknown) => error instanceof ApiRequestError ? `${error.message} (${error.code})` : error instanceof Error ? error.message : 'Something went wrong';
const TERMINAL = new Set(['completed', 'failed', 'cancelled']);

function useAction() {
  const keys = useRef(new Map<string, string>());
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  // One idempotency key per intent (e.g. "approve:<id>"), kept until it succeeds, so a retry is safe.
  const run = useCallback(async (intent: string, path: string, after: () => void) => {
    const key = keys.current.get(intent) ?? newIdempotencyKey();
    keys.current.set(intent, key);
    setBusy(intent);
    setError(null);
    try {
      await apiPost(path, {}, key);
      keys.current.delete(intent);
      after();
    } catch (caught) { setError(errorText(caught)); } finally { setBusy(null); }
  }, []);
  return { busy, error, run };
}

function AudioPlayer({ missionId, artifact }: { missionId: string; artifact: Artifact }) {
  const parsed = audioResultSchema.safeParse(artifact.content);
  const [url, setUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => () => { if (url) URL.revokeObjectURL(url); }, [url]);
  if (!parsed.success) return <p className="error">Audio artifact failed validation and is not shown.</p>;
  const result = parsed.data;
  if (artifact.mode === 'fixture' || !result.audio) {
    return <p className="muted"><StateChip kind="fixture" /> No audio was generated{result.note ? ` — ${result.note}` : '.'} ({result.characters} script characters)</p>;
  }
  return (
    <div className="stack">
      <p className="muted small"><StateChip kind="live" /> ElevenLabs MP3 · {(result.audio.bytes / 1024).toFixed(0)} KB{result.audio.durationSeconds ? ` · ~${Math.round(result.audio.durationSeconds)} s` : ''}</p>
      {url ? <audio controls src={url} /> : (
        <button className="button button--quiet" onClick={() => {
          apiBlob(`/v1/missions/${missionId}/artifacts/${artifact.id}/audio`).then((blob) => setUrl(URL.createObjectURL(blob)), (caught: unknown) => setError(errorText(caught)));
        }}>Load audio briefing</button>
      )}
      {error && <p className="error">{error}</p>}
    </div>
  );
}

function Cite({ ids }: { ids: string[] }) {
  if (!ids.length) return null;
  return <span className="cite">{ids.map((id) => <a key={id} href={`#source-${id}`}>[{id}]</a>)}</span>;
}

function ReportView({ artifact }: { artifact: Artifact }) {
  const parsed = reportSchema.safeParse(artifact.content);
  if (!parsed.success) return <p className="error">Report failed validation and is not shown.</p>;
  const report = parsed.data;
  return (
    <div className="report">
      <p className="muted small"><StateChip kind={artifact.mode === 'live' ? 'live' : 'fixture'} /> {artifact.mode === 'fixture' ? 'Deterministic fixture text — not real research.' : 'Generated from the sources below.'}</p>
      <p>{report.executiveSummary}</p>
      {report.competitors.length > 0 && <><h3>Competitors</h3><ul>{report.competitors.map((c, i) => <li key={i}><strong>{c.name}</strong> — {c.note} <Cite ids={c.sourceIds} /></li>)}</ul></>}
      {report.opportunities.length > 0 && <><h3>Opportunities</h3><ul>{report.opportunities.map((o, i) => <li key={i}>{o.text} <Cite ids={o.sourceIds} /></li>)}</ul></>}
      {report.recommendations.length > 0 && <><h3>Recommendations</h3><ul>{report.recommendations.map((r, i) => (
        <li key={i}>{r.text} {r.basis === 'suggestion' ? <span className="tag">ATLAS suggestion, not sourced</span> : <Cite ids={r.sourceIds} />}</li>
      ))}</ul></>}
      {report.limitations.length > 0 && <><h3>Limitations</h3><ul className="muted">{report.limitations.map((l, i) => <li key={i}>{l}</li>)}</ul></>}
      <h3>Sources</h3>
      {report.sources.length === 0 ? <p className="muted">No sources.</p> : (
        <ol className="sources">{report.sources.map((source) => {
          const href = safeHref(source.url);
          return <li key={source.id} id={`source-${source.id}`}><span className="tag">{source.id}</span> {href
            ? <a href={href} target="_blank" rel="noopener noreferrer nofollow">{source.title}</a>
            : <span>{source.title}</span>} <span className="muted small">{href ? new URL(href).hostname : ''}</span></li>;
        })}</ol>
      )}
    </div>
  );
}

function PaymentRow({ payment, agentName, onDecide, busy }: {
  payment: Payment; agentName: string; busy: string | null; onDecide: (approvalId: string, approve: boolean) => void;
}) {
  const explorer = payment.status === 'confirmed' && payment.receipt ? safeHref(payment.receipt.explorerUrl) : null;
  const pendingApproval = payment.status === 'awaiting_approval' && payment.approval?.status === 'pending' ? payment.approval : null;
  return (
    <li className="payment" data-status={payment.status}>
      <div className="payment__main">
        <strong>{agentName}</strong>
        <span className="mono">{money(payment.amount.baseUnits, payment.amount.decimals)} {assetLabel(payment.amount.mint)}</span>
        <StateChip kind={paymentChip(payment.status)} label={payment.status === 'awaiting_approval' ? undefined : statusText(payment.status)} />
        <span className="muted small">{payment.protocol === 'direct-devnet' ? 'direct devnet transfer (not x402)' : payment.protocol}</span>
      </div>
      <div className="payment__detail muted small">
        {payment.status === 'simulated' && 'Fixture payment: no transaction exists.'}
        {explorer && <>Receipt {shortSig(payment.receipt!.signature)} · {payment.receipt!.confirmation} · <a href={explorer} target="_blank" rel="noopener noreferrer">View on Solana Explorer (devnet)</a></>}
        {!explorer && payment.signature && payment.status !== 'confirmed' && <>Signature {shortSig(payment.signature)} — not confirmed; do not treat as paid.</>}
        {payment.failureCode && <> · {payment.failureCode}</>}
      </div>
      {pendingApproval && (
        <div className="row">
          <span className="muted small">Expires {time(pendingApproval.expiresAt)}</span>
          <button className="button button--primary" disabled={busy !== null} onClick={() => onDecide(pendingApproval.id, true)}>Approve payment</button>
          <button className="button button--quiet" disabled={busy !== null} onClick={() => onDecide(pendingApproval.id, false)}>Reject</button>
        </div>
      )}
    </li>
  );
}

function MissionScreen({ missionId }: { missionId: string }) {
  const [detail, setDetail] = useState<MissionDetail | null>(null);
  const [artifacts, setArtifacts] = useState<Artifact[]>([]);
  const [agents, setAgents] = useState<Map<string, DirectoryAgent>>(new Map());
  const [loadError, setLoadError] = useState<string | null>(null);
  const action = useAction();

  const load = useCallback(async () => {
    try {
      const [d, a] = await Promise.all([
        apiGet<MissionDetail>(`/v1/missions/${missionId}`),
        apiGet<{ artifacts: Artifact[] }>(`/v1/missions/${missionId}/artifacts`),
      ]);
      setDetail(d);
      setArtifacts(a.artifacts);
      setLoadError(null);
    } catch (caught) { setLoadError(errorText(caught)); }
  }, [missionId]);

  const feed = useMissionEvents(missionId, () => { void load(); });

  useEffect(() => {
    void load();
    apiGet<{ agents: DirectoryAgent[] }>('/v1/agents/directory').then(({ agents: list }) => setAgents(new Map(list.map((agent) => [agent.id, agent]))), () => undefined);
  }, [load]);

  if (loadError && !detail) return <p className="error" role="alert">{loadError}</p>;
  if (!detail) return <p className="muted" role="status">Loading mission…</p>;
  const { mission, tasks, payments } = detail;
  const decimals = mission.budget.asset.decimals;
  const name = (id: string | null) => (id && agents.get(id)?.name) ?? (id ? 'agent' : 'ATLAS');
  const totals = paymentTotals(feed.view);
  const report = artifacts.find((artifact) => artifact.kind === 'report');
  const audio = artifacts.find((artifact) => artifact.kind === 'audio');
  const research = artifacts.find((artifact) => artifact.kind === 'research');
  const researchParsed = research ? researchResultSchema.safeParse(research.content) : null;

  return (
    <>
      <div className="page-head">
        <div>
          <p className="page-head__path"><Link href="/missions">Missions</Link> / {mission.id.slice(0, 8)}</p>
          <h1 className="objective">{mission.objective}</h1>
          <div className="row">
            <StateChip kind={missionChip(mission.status)} label={statusText(mission.status)} />
            <StateChip kind={mission.mode === 'live' ? 'live' : 'fixture'} />
            {mission.planner && <span className="muted small">planner: {mission.planner}</span>}
            {mission.failureCode && <span className="error small">{mission.failureCode}</span>}
            <span className="muted small" data-testid="realtime">{feed.realtime === 'subscribed' ? 'Realtime connected' : feed.realtime === 'polling' ? 'Polling for updates' : 'Connecting…'}</span>
          </div>
        </div>
        <div className="row">
          {mission.status === 'draft' && <button className="button button--primary" disabled={action.busy !== null}
            onClick={() => void action.run('start', `/v1/missions/${missionId}/start`, () => { void load(); feed.sync(); })}>Start mission</button>}
          {!TERMINAL.has(mission.status) && mission.status !== 'draft' && <button className="button button--quiet" disabled={action.busy !== null}
            onClick={() => { if (confirm('Cancel this mission? Unsubmitted reservations are released.')) void action.run('cancel', `/v1/missions/${missionId}/cancel`, () => { void load(); feed.sync(); }); }}>Cancel</button>}
          {feed.view.lastSequence !== '0' && <Link className="button button--quiet" href={`/missions/${missionId}/city`}>Open city</Link>}
        </div>
      </div>
      {action.error && <p className="error" role="alert">{action.error}</p>}
      {feed.error && <p className="error" role="alert">Event sync: {feed.error}</p>}
      {feed.rejected.length > 0 && <p className="error" role="alert">{feed.rejected.length} event(s) failed validation and were not applied.</p>}
      {mission.mode === 'fixture' && <div className="notice"><strong>Fixture mode.</strong>&nbsp;Providers return labeled sample content and payments are simulated. No transaction is created.</div>}

      <div className="detail-layout">
        <div className="stack-lg">
          <section className="panel pad">
            <h2>Budget</h2>
            <dl className="stats">
              <div><dt>Cap</dt><dd>{money(mission.budget.capBaseUnits, decimals)}</dd></div>
              <div><dt>Reserved</dt><dd>{money(mission.budget.reservedBaseUnits, decimals)}</dd></div>
              <div><dt>Spent</dt><dd>{money(mission.budget.spentBaseUnits, decimals)}</dd></div>
              <div><dt>Remaining</dt><dd>{money(mission.budget.remainingBaseUnits, decimals)}</dd></div>
              <div><dt>Paid calls</dt><dd>{mission.budget.paidCalls} / {mission.budget.maxPaidCalls}</dd></div>
              <div><dt>Auto-approve ≤</dt><dd>{money(mission.budget.autoPaymentLimitBaseUnits, decimals)}</dd></div>
            </dl>
            <p className="muted small">{assetLabel(mission.budget.asset.mint)} · confirmed {money(totals.confirmed, decimals)} · simulated {money(totals.simulated, decimals)} · pending {money(totals.pending, decimals)}</p>
          </section>

          <section className="panel pad">
            <h2>Tasks</h2>
            {tasks.length === 0 ? <p className="muted">{mission.status === 'draft' ? 'Start the mission to let ATLAS plan.' : 'Planning…'}</p> : (
              <ol className="tasks">{tasks.map((task) => (
                <li key={task.id}>
                  <span className="tasks__cap">{task.capability}</span>
                  <span>{name(task.agentId)}</span>
                  <StateChip kind={taskChip(task.status)} label={statusText(task.status)} />
                  {task.errorCode && <span className="error small">{task.errorCode}</span>}
                </li>
              ))}</ol>
            )}
          </section>

          <section className="panel pad">
            <h2>Payments</h2>
            {payments.length === 0 ? <p className="muted">No payments yet.</p> : (
              <ul className="payments">{payments.map((payment) => (
                <PaymentRow key={payment.id} payment={payment} agentName={name(payment.agentId)} busy={action.busy}
                  onDecide={(approvalId, approve) => void action.run(`${approve ? 'approve' : 'reject'}:${approvalId}`,
                    `/v1/approvals/${approvalId}/${approve ? 'approve' : 'reject'}`, () => { void load(); feed.sync(); })} />
              ))}</ul>
            )}
          </section>

          <section className="panel pad">
            <h2>Report</h2>
            {report ? <ReportView artifact={report} /> : <p className="muted">The report appears when analysis completes.</p>}
            {researchParsed?.success && <p className="muted small">Research: {researchParsed.data.sources.length} source(s) from SCOUT ({research!.mode}).</p>}
          </section>

          <section className="panel pad">
            <h2>Audio briefing</h2>
            {audio ? <AudioPlayer missionId={missionId} artifact={audio} /> : <p className="muted">ECHO narrates the report after it is ready.</p>}
          </section>
        </div>

        <aside className="activity">
          <div className="activity__heading">
            <div><h2>Event log</h2><p>Persisted events, in order</p></div>
            <span className="activity__count">{feed.events.length}</span>
          </div>
          <ol className="activity__list feed" data-testid="event-feed">
            {feed.events.map((event) => {
              const described = describeEvent(event, name);
              return (
                <li key={event.id} className="activity-event">
                  <span className={`activity-event__mark activity-event__mark--${described.tone}`} />
                  <div>
                    <span className="activity-event__seq">#{event.sequence} · {time(event.occurredAt)}</span>
                    <strong>{described.title}</strong>
                  </div>
                </li>
              );
            })}
          </ol>
          {feed.view.sequenceGap && <p className="error small pad">Event gap: later events are held back until the missing one loads.</p>}
        </aside>
      </div>
    </>
  );
}

export default function MissionPage() {
  const params = useParams<{ id: string }>();
  return (
    <AppShell crumb={<><Link href="/missions">Missions</Link><span>/</span><strong>Mission</strong></>}>
      {() => <MissionScreen missionId={params.id} />}
    </AppShell>
  );
}
