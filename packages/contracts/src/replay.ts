import type { MissionEvent } from './events.ts';
import type { MissionStatus, Money, PaymentStatus, TaskStatus } from './primitives.ts';

export type { MissionEvent } from './events.ts';

export type TaskView = {
  id: string;
  key: string;
  capability: string;
  status: TaskStatus;
  agentId: string | null;
  dependsOn: string[];
  reasonCode: string | null;
};

export type PaymentView = {
  intentId: string;
  taskId: string | null;
  toAgentId: string | null;
  protocol: 'fixture' | 'x402' | 'direct-devnet' | null;
  amount: Money;
  status: PaymentStatus;
  signature: string | null;
  receiptId: string | null;
  reasonCode: string | null;
  approvalId: string | null;
};

export type MissionView = {
  status: MissionStatus;
  lastSequence: string;
  /** True once an event arrived out of order; later events are held back, never guessed. */
  sequenceGap: boolean;
  planner: 'template' | 'model' | null;
  taskOrder: string[];
  tasks: Record<string, TaskView>;
  payments: Record<string, PaymentView>;
  artifacts: Array<{ artifactId: string; taskId: string; kind: string; mode: 'fixture' | 'live' }>;
  failureCode: string | null;
};

export const initialMissionView: MissionView = {
  status: 'draft',
  lastSequence: '0',
  sequenceGap: false,
  planner: null,
  taskOrder: [],
  tasks: {},
  payments: {},
  artifacts: [],
  failureCode: null,
};

function updateTask(view: MissionView, taskId: string, patch: Partial<TaskView>): MissionView {
  const current = view.tasks[taskId] ?? {
    id: taskId, key: taskId, capability: 'unknown', status: 'queued' as const, agentId: null, dependsOn: [], reasonCode: null,
  };
  const order = view.tasks[taskId] ? view.taskOrder : [...view.taskOrder, taskId];
  return { ...view, taskOrder: order, tasks: { ...view.tasks, [taskId]: { ...current, ...patch } } };
}

function updatePayment(view: MissionView, intentId: string, patch: Partial<PaymentView> & { amount?: Money }): MissionView {
  const current = view.payments[intentId];
  if (!current && !patch.amount) return view;
  const base: PaymentView = current ?? {
    intentId, taskId: null, toAgentId: null, protocol: null, amount: patch.amount!, status: 'proposed',
    signature: null, receiptId: null, reasonCode: null, approvalId: null,
  };
  return { ...view, payments: { ...view.payments, [intentId]: { ...base, ...patch } } };
}

/**
 * Pure projection shared by live updates and replay. Applies only the next
 * sequence number; duplicates are ignored and gaps are flagged, not filled.
 */
export function applyMissionEvent(view: MissionView, event: MissionEvent): MissionView {
  const current = BigInt(view.lastSequence);
  const incoming = BigInt(event.sequence);
  if (incoming <= current) return view;
  if (incoming !== current + 1n) return view.sequenceGap ? view : { ...view, sequenceGap: true };

  const next: MissionView = { ...view, lastSequence: event.sequence, sequenceGap: false };
  switch (event.type) {
    case 'mission.started':
      return { ...next, status: 'planning' };
    case 'mission.plan_created': {
      let planned: MissionView = { ...next, status: 'running', planner: event.payload.planner };
      for (const task of event.payload.tasks) {
        planned = updateTask(planned, task.taskId, {
          key: task.key, capability: task.capability, dependsOn: task.dependsOn,
          status: task.dependsOn.length ? 'waiting_dependencies' : 'queued',
        });
      }
      return planned;
    }
    case 'agent.discovered':
      return updateTask(next, event.payload.taskId, { status: 'discovering', agentId: event.payload.agentId });
    case 'task.assigned':
      return updateTask(next, event.payload.taskId, { status: 'awaiting_payment', agentId: event.payload.agentId });
    case 'task.started':
      return updateTask(next, event.payload.taskId, { status: 'running', agentId: event.payload.agentId });
    case 'task.completed':
      return updateTask(next, event.payload.taskId, { status: 'completed', agentId: event.payload.agentId });
    case 'task.failed':
      return updateTask(next, event.payload.taskId, { status: 'failed', reasonCode: event.payload.reasonCode });
    case 'payment.proposed':
      return updatePayment(next, event.payload.intentId, {
        taskId: event.payload.taskId, toAgentId: event.payload.toAgentId, protocol: event.payload.protocol,
        amount: event.payload.amount, status: 'reserved',
      });
    case 'approval.requested':
      return {
        ...updatePayment(next, event.payload.intentId, { status: 'awaiting_approval', approvalId: event.payload.approvalId }),
        status: 'awaiting_approval',
      };
    case 'approval.decided': {
      const decided = event.payload.decision === 'approved'
        ? updatePayment(next, event.payload.intentId, { status: 'authorized' })
        : next;
      return { ...decided, status: decided.status === 'awaiting_approval' ? 'running' : decided.status };
    }
    case 'payment.simulated':
      return updatePayment(next, event.payload.intentId, { status: 'simulated', amount: event.payload.amount });
    case 'payment.submitted':
      return updatePayment(next, event.payload.intentId, { status: 'submitted', signature: event.payload.signature });
    case 'payment.unknown':
      return updatePayment(next, event.payload.intentId, { status: 'unknown' });
    case 'payment.confirmed':
      return updatePayment(next, event.payload.intentId, {
        status: 'confirmed', signature: event.payload.signature, receiptId: event.payload.receiptId, amount: event.payload.amount,
      });
    case 'payment.rejected':
      return updatePayment(next, event.payload.intentId, { status: 'rejected', reasonCode: event.payload.reasonCode });
    case 'payment.failed': {
      const failed = updatePayment(next, event.payload.intentId, { status: 'failed', reasonCode: event.payload.reasonCode });
      return { ...failed, status: failed.status === 'awaiting_approval' ? 'running' : failed.status };
    }
    case 'artifact.created':
      return { ...next, artifacts: [...next.artifacts, { artifactId: event.payload.artifactId, taskId: event.payload.taskId, kind: event.payload.kind, mode: event.payload.mode }] };
    case 'mission.completed':
      return { ...next, status: 'completed' };
    case 'mission.failed':
      return { ...next, status: 'failed', failureCode: event.payload.reasonCode };
    case 'mission.cancelled':
      return { ...next, status: 'cancelled', failureCode: event.payload.reasonCode };
  }
}

export function taskByKey(view: MissionView, key: string): TaskView | undefined {
  return view.taskOrder.map((id) => view.tasks[id]!).find((task) => task.key === key);
}

/**
 * Totals in base units per bucket. Confirmed means verified on chain; simulated
 * is fixture-only; pending is reserved/approval/submitted/unknown.
 */
export function paymentTotals(view: MissionView): { confirmed: bigint; simulated: bigint; pending: bigint } {
  const totals = { confirmed: 0n, simulated: 0n, pending: 0n };
  for (const payment of Object.values(view.payments)) {
    const amount = BigInt(payment.amount.baseUnits);
    if (payment.status === 'confirmed') totals.confirmed += amount;
    else if (payment.status === 'simulated') totals.simulated += amount;
    else if (!['rejected', 'failed'].includes(payment.status)) totals.pending += amount;
  }
  return totals;
}
