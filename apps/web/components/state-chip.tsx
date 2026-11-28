/**
 * One visual vocabulary for every state. Simulated, pending, confirmed, unknown and failed
 * never share a color or label, so a fixture can't be mistaken for a settled payment.
 */
export type ChipKind =
  | 'simulated' | 'pending' | 'confirmed' | 'unknown' | 'failed'
  | 'live' | 'fixture' | 'replay' | 'running' | 'done' | 'idle' | 'approval';

const LABEL: Record<ChipKind, string> = {
  simulated: 'Simulated', pending: 'Pending', confirmed: 'Confirmed on devnet', unknown: 'Unknown — reconciling',
  failed: 'Failed', live: 'Live', fixture: 'Fixture', replay: 'Replay', running: 'Running', done: 'Done',
  idle: 'Queued', approval: 'Needs approval',
};

export function StateChip({ kind, label }: { kind: ChipKind; label?: string }) {
  return <span className={`chip chip--${kind}`} data-state={kind}>{label ?? LABEL[kind]}</span>;
}

export function paymentChip(status: string): ChipKind {
  switch (status) {
    case 'simulated': return 'simulated';
    case 'confirmed': return 'confirmed';
    case 'unknown': return 'unknown';
    case 'failed': case 'rejected': return 'failed';
    case 'awaiting_approval': return 'approval';
    default: return 'pending';
  }
}

export function missionChip(status: string): ChipKind {
  switch (status) {
    case 'completed': return 'done';
    case 'failed': case 'cancelled': return 'failed';
    case 'awaiting_approval': return 'approval';
    case 'draft': return 'idle';
    default: return 'running';
  }
}

export function taskChip(status: string): ChipKind {
  switch (status) {
    case 'completed': return 'done';
    case 'failed': case 'cancelled': return 'failed';
    case 'queued': case 'waiting_dependencies': return 'idle';
    default: return 'running';
  }
}

export const statusText = (status: string) => status.replaceAll('_', ' ');
