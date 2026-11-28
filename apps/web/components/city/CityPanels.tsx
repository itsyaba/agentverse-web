'use client';

import { PLOTS, PLOT_ORDER, type CityModel, type Plot } from '../../lib/city/model';
import type { MissionView } from '@agentverse/contracts/replay';
import { assetLabel, money, safeHref, shortSig } from '../../lib/format';
import type { Payment } from '../../lib/types';
import { StateChip, paymentChip, statusText, taskChip } from '../state-chip';
import { BUILDING_COLOR, PAYMENT_COLOR, STATE_TEXT } from './palette';

/** Keyboard-accessible list of the same buildings the scene shows. */
export function CityList({ model, selected, onSelect }: { model: CityModel; selected: Plot | null; onSelect: (plot: Plot) => void }) {
  return (
    <ul className="city-list" aria-label="Buildings">
      {PLOT_ORDER.map((plot) => (
        <li key={plot}>
          <button type="button" aria-pressed={selected === plot} onClick={() => onSelect(plot)} data-plot={plot} data-state={model.buildings[plot].state}>
            <span className="city-list__dot" style={{ background: BUILDING_COLOR[model.buildings[plot].state] }} />
            <strong>{PLOTS[plot].name}</strong>
            <span className="muted small">{STATE_TEXT[model.buildings[plot].state]}</span>
          </button>
        </li>
      ))}
    </ul>
  );
}

export function SceneLegend() {
  const items: Array<[string, string, boolean]> = [
    ['Confirmed payment (moving)', PAYMENT_COLOR.confirmed, false],
    ['Pending / needs approval', PAYMENT_COLOR.pending, true],
    ['Simulated (fixture)', PAYMENT_COLOR.simulated, true],
    ['Unknown — reconciling', PAYMENT_COLOR.unknown, true],
    ['Failed', PAYMENT_COLOR.failed, true],
    ['Information packet', '#38bdf8', false],
  ];
  return (
    <ul className="legend" aria-label="Legend">
      {items.map(([label, color, dashed]) => (
        <li key={label}><span className={`legend__swatch${dashed ? ' legend__swatch--dashed' : ''}`} style={{ borderColor: color, background: dashed ? 'transparent' : color }} />{label}</li>
      ))}
    </ul>
  );
}

/** Details for a selected building, from the replayed view plus stored receipts for confirmed payments. */
export function SelectionPanel({ plot, view, model, payments, agentIdBySlug, name }: {
  plot: Plot | null; view: MissionView; model: CityModel; payments: Payment[];
  agentIdBySlug: ReadonlyMap<string, string>; name: (agentId: string | null) => string;
}) {
  if (!plot) return <p className="muted small">Select a building in the city or the list to inspect it.</p>;
  const building = model.buildings[plot];
  const tasks = building.taskIds.map((id) => view.tasks[id]!).filter(Boolean);
  const agentId = agentIdBySlug.get(plot);
  const related = plot === 'treasury'
    ? Object.values(view.payments)
    : Object.values(view.payments).filter((payment) => payment.toAgentId === agentId);
  const receipts = new Map(payments.map((payment) => [payment.id, payment]));
  return (
    <div className="stack" data-testid="selection">
      <div>
        <h2>{PLOTS[plot].name}</h2>
        <p className="muted small">{PLOTS[plot].role} · {STATE_TEXT[building.state]}</p>
      </div>
      {tasks.length > 0 && (
        <ul className="plain">
          {tasks.map((task) => <li key={task.id}><span className="tasks__cap">{task.capability}</span> <StateChip kind={taskChip(task.status)} label={statusText(task.status)} />{task.reasonCode && <span className="error small"> {task.reasonCode}</span>}</li>)}
        </ul>
      )}
      {related.length > 0 && (
        <ul className="plain">
          {related.map((payment) => {
            const stored = receipts.get(payment.intentId);
            const explorer = payment.status === 'confirmed' && stored?.receipt ? safeHref(stored.receipt.explorerUrl) : null;
            return (
              <li key={payment.intentId}>
                {plot === 'treasury' && <strong>{name(payment.toAgentId)} </strong>}
                <span className="mono">{money(payment.amount.baseUnits, payment.amount.decimals)} {assetLabel(payment.amount.mint)}</span>{' '}
                <StateChip kind={paymentChip(payment.status)} label={statusText(payment.status)} />{' '}
                {explorer && <a className="small" href={explorer} target="_blank" rel="noopener noreferrer">receipt {shortSig(stored!.receipt!.signature)}</a>}
              </li>
            );
          })}
        </ul>
      )}
      {plot !== 'treasury' && view.artifacts.filter((a) => building.taskIds.includes(a.taskId)).map((artifact) => (
        <p key={artifact.artifactId} className="small">Artifact: {artifact.kind.replace('_', ' ')} <StateChip kind={artifact.mode === 'live' ? 'live' : 'fixture'} /></p>
      ))}
    </div>
  );
}
