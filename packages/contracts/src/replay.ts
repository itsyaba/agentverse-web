import type { MissionEvent } from './index.js';

export type { MissionEvent } from './index.js';

export type MissionView = {
  status: 'draft' | 'running' | 'completed';
  lastSequence: string;
  taskStatus: Record<string, 'queued' | 'running' | 'completed'>;
  proposedPayments: string[];
  simulatedPayments: string[];
  artifactIds: string[];
  sequenceGap: boolean;
};

export const initialMissionView: MissionView = {
  status: 'draft',
  lastSequence: '0',
  taskStatus: {},
  proposedPayments: [],
  simulatedPayments: [],
  artifactIds: [],
  sequenceGap: false,
};

/** Pure projection shared by live catch-up and replay. Duplicate events are ignored. */
export function applyMissionEvent(view: MissionView, event: MissionEvent): MissionView {
  const current = BigInt(view.lastSequence);
  const incoming = BigInt(event.sequence);
  if (incoming <= current) return view;
  if (incoming !== current + BigInt(1)) return { ...view, sequenceGap: true };

  const next: MissionView = { ...view, lastSequence: event.sequence };
  switch (event.type) {
    case 'mission.started':
      return { ...next, status: 'running' };
    case 'task.started':
      return { ...next, taskStatus: { ...view.taskStatus, [event.payload.taskId]: 'running' } };
    case 'task.completed':
      return { ...next, taskStatus: { ...view.taskStatus, [event.payload.taskId]: 'completed' } };
    case 'payment.proposed':
      return { ...next, proposedPayments: [...view.proposedPayments, event.payload.intentId] };
    case 'payment.simulated':
      return { ...next, simulatedPayments: [...view.simulatedPayments, event.payload.fixtureId] };
    case 'artifact.created':
      return { ...next, artifactIds: [...view.artifactIds, event.payload.artifactId] };
    case 'mission.completed':
      return { ...next, status: 'completed' };
  }
}
