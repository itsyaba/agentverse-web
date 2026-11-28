import type { MissionEvent } from '@agentverse/contracts';

export type EventTone = 'violet' | 'cyan' | 'mint' | 'amber' | 'rose' | 'quiet';

/** Human text for an event. Payloads are summaries only; names come from the agent directory. */
export function describeEvent(event: MissionEvent, name: (agentId: string | null) => string): { title: string; tone: EventTone } {
  const p = event.payload as Record<string, unknown>;
  const agent = name(typeof p.agentId === 'string' ? p.agentId : typeof p.toAgentId === 'string' ? p.toAgentId : null);
  switch (event.type) {
    case 'mission.started': return { title: 'Mission started', tone: 'violet' };
    case 'mission.plan_created': return { title: `Plan created (${event.payload.planner}) · ${event.payload.tasks.length} tasks`, tone: 'violet' };
    case 'agent.discovered': return { title: `Discovered ${agent} for ${event.payload.taskId.slice(0, 8)}`, tone: 'cyan' };
    case 'task.assigned': return { title: `Assigned task to ${agent}`, tone: 'cyan' };
    case 'task.started': return { title: `${agent} started work`, tone: 'cyan' };
    case 'task.completed': return { title: `${agent} completed a task`, tone: 'mint' };
    case 'task.failed': return { title: `Task failed · ${event.payload.reasonCode}`, tone: 'rose' };
    case 'payment.proposed': return { title: `Payment reserved for ${agent} (${event.payload.protocol})`, tone: 'amber' };
    case 'approval.requested': return { title: 'Payment needs founder approval', tone: 'amber' };
    case 'approval.decided': return { title: `Approval ${event.payload.decision}`, tone: event.payload.decision === 'approved' ? 'mint' : 'rose' };
    case 'payment.simulated': return { title: 'Payment simulated (fixture, no transaction)', tone: 'quiet' };
    case 'payment.submitted': return { title: 'Payment submitted to devnet', tone: 'amber' };
    case 'payment.unknown': return { title: 'Payment outcome unknown — reconciling', tone: 'amber' };
    case 'payment.confirmed': return { title: 'Payment confirmed on devnet', tone: 'mint' };
    case 'payment.rejected': return { title: `Payment rejected · ${event.payload.reasonCode}`, tone: 'rose' };
    case 'payment.failed': return { title: `Payment failed · ${event.payload.reasonCode}`, tone: 'rose' };
    case 'artifact.created': return { title: `Artifact: ${event.payload.kind.replace('_', ' ')} (${event.payload.mode})`, tone: 'mint' };
    case 'mission.completed': return { title: 'Mission completed', tone: 'mint' };
    case 'mission.failed': return { title: `Mission failed · ${event.payload.reasonCode}`, tone: 'rose' };
    case 'mission.cancelled': return { title: `Mission cancelled · ${event.payload.reasonCode}`, tone: 'rose' };
  }
}
