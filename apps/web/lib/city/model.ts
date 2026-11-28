import type { MissionEvent } from '@agentverse/contracts';
import type { MissionView, PaymentView } from '@agentverse/contracts/replay';

/**
 * Pure scene model derived from the shared mission reducer. R3F components render this;
 * they never read events or call the API themselves.
 */
export type Plot = 'atlas' | 'scout' | 'echo' | 'treasury';
export const PLOTS: Record<Plot, { x: number; z: number; name: string; role: string }> = {
  atlas: { x: 0, z: 0, name: 'ATLAS HQ', role: 'Orchestrator · plans, analyses, pays' },
  scout: { x: -8, z: 4, name: 'SCOUT Lab', role: 'Research provider' },
  echo: { x: 4, z: -8, name: 'ECHO Tower', role: 'Audio provider' },
  treasury: { x: 6, z: 6, name: 'Treasury', role: 'Mission budget and payments' },
};
export const PLOT_ORDER: Plot[] = ['atlas', 'scout', 'echo', 'treasury'];

export type BuildingState = 'idle' | 'discovered' | 'awaiting_payment' | 'active' | 'done' | 'failed';
export type PaymentVisualState = 'pending' | 'approval' | 'simulated' | 'confirmed' | 'unknown' | 'failed';

export type PaymentVisual = {
  intentId: string; to: Plot | null; state: PaymentVisualState; baseUnits: string; decimals: number; protocol: PaymentView['protocol'];
};
export type Packet = { artifactId: string; from: Plot; kind: string; mode: 'fixture' | 'live' };
export type Link = { from: Plot; to: Plot };

export type CityModel = {
  missionStatus: MissionView['status'];
  failureCode: string | null;
  buildings: Record<Plot, { state: BuildingState; taskIds: string[] }>;
  payments: PaymentVisual[];
  packets: Packet[];
  links: Link[];
  approvalPending: boolean;
  /** Building touched by the most recent event, for a short highlight. */
  focus: Plot | null;
  sequenceGap: boolean;
};

const PROVIDER_PLOTS = new Set<Plot>(['atlas', 'scout', 'echo']);

export function plotForAgent(agentId: string | null, slugById: ReadonlyMap<string, string>): Plot | null {
  if (!agentId) return null;
  const slug = slugById.get(agentId);
  return slug && PROVIDER_PLOTS.has(slug as Plot) ? (slug as Plot) : null;
}

export function paymentVisualState(status: PaymentView['status']): PaymentVisualState {
  switch (status) {
    case 'simulated': return 'simulated';
    case 'confirmed': return 'confirmed';
    case 'unknown': return 'unknown';
    case 'failed': case 'rejected': return 'failed';
    case 'awaiting_approval': return 'approval';
    default: return 'pending';
  }
}

function hqState(status: MissionView['status']): BuildingState {
  if (status === 'completed') return 'done';
  if (status === 'failed' || status === 'cancelled') return 'failed';
  if (status === 'draft') return 'idle';
  return 'active';
}

const RANK: Record<BuildingState, number> = { idle: 0, done: 1, discovered: 2, awaiting_payment: 3, active: 4, failed: 5 };

function taskBuildingState(status: string): BuildingState {
  switch (status) {
    case 'completed': return 'done';
    case 'failed': return 'failed';
    case 'running': case 'validating': return 'active';
    case 'awaiting_payment': return 'awaiting_payment';
    case 'discovering': return 'discovered';
    default: return 'idle';
  }
}

export function buildCityModel(view: MissionView, slugById: ReadonlyMap<string, string>, lastEvent?: MissionEvent): CityModel {
  const buildings: CityModel['buildings'] = {
    atlas: { state: hqState(view.status), taskIds: [] },
    scout: { state: 'idle', taskIds: [] },
    echo: { state: 'idle', taskIds: [] },
    treasury: { state: 'idle', taskIds: [] },
  };
  const taskPlot = new Map<string, Plot>();
  for (const taskId of view.taskOrder) {
    const task = view.tasks[taskId]!;
    const plot = plotForAgent(task.agentId, slugById);
    if (!plot) continue;
    taskPlot.set(taskId, plot);
    buildings[plot].taskIds.push(taskId);
    if (plot === 'atlas') continue; // HQ reflects the mission as a whole.
    const next = taskBuildingState(task.status);
    if (RANK[next] > RANK[buildings[plot].state]) buildings[plot].state = next;
  }

  const payments: PaymentVisual[] = Object.values(view.payments).map((payment) => ({
    intentId: payment.intentId,
    to: plotForAgent(payment.toAgentId, slugById),
    state: paymentVisualState(payment.status),
    baseUnits: payment.amount.baseUnits,
    decimals: payment.amount.decimals,
    protocol: payment.protocol,
  }));
  if (payments.some((payment) => ['pending', 'approval', 'unknown'].includes(payment.state))) buildings.treasury.state = 'active';
  else if (payments.some((payment) => payment.state === 'confirmed' || payment.state === 'simulated')) buildings.treasury.state = 'done';

  const packets: Packet[] = [];
  for (const artifact of view.artifacts) {
    const from = taskPlot.get(artifact.taskId);
    if (from && from !== 'atlas') packets.push({ artifactId: artifact.artifactId, from, kind: artifact.kind, mode: artifact.mode });
  }

  const links: Link[] = [];
  const seen = new Set<string>();
  for (const taskId of view.taskOrder) {
    const to = taskPlot.get(taskId);
    for (const dep of view.tasks[taskId]!.dependsOn) {
      const from = taskPlot.get(dep);
      const key = `${from}>${to}`;
      if (from && to && from !== to && !seen.has(key)) { seen.add(key); links.push({ from, to }); }
    }
  }

  return {
    missionStatus: view.status,
    failureCode: view.failureCode,
    buildings,
    payments,
    packets,
    links,
    approvalPending: payments.some((payment) => payment.state === 'approval'),
    focus: lastEvent ? focusOf(lastEvent, view, slugById) : null,
    sequenceGap: view.sequenceGap,
  };
}

function focusOf(event: MissionEvent, view: MissionView, slugById: ReadonlyMap<string, string>): Plot | null {
  const payload = event.payload as Record<string, unknown>;
  if (typeof payload.agentId === 'string') return plotForAgent(payload.agentId, slugById);
  if (typeof payload.toAgentId === 'string') return 'treasury';
  if (event.type.startsWith('payment.') || event.type.startsWith('approval.')) return 'treasury';
  if (event.type === 'artifact.created') {
    const task = view.tasks[event.payload.taskId];
    return plotForAgent(task?.agentId ?? null, slugById);
  }
  return event.type.startsWith('mission.') ? 'atlas' : null;
}
