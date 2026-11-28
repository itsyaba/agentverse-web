import type { Money, Report } from '@agentverse/contracts';

export type Company = { id: string; name: string; role: string; createdAt: string; missionCount: number };

export type Mission = {
  id: string; companyId: string; objective: string; status: string; mode: 'fixture' | 'live';
  planner: string | null; failureCode: string | null; lastEventSequence: string;
  budget: {
    asset: { network: string; mint: string; decimals: number };
    capBaseUnits: string; reservedBaseUnits: string; spentBaseUnits: string; remainingBaseUnits: string;
    autoPaymentLimitBaseUnits: string; paidCalls: number; maxPaidCalls: number;
  };
  deadlineMinutes: number; deadlineAt: string | null; createdAt: string; startedAt: string | null; completedAt: string | null;
};

export type Task = {
  id: string; key: string; capability: string; agentId: string | null; status: string; attempt: number;
  errorCode: string | null; dependsOn: string[]; startedAt: string | null; completedAt: string | null;
};

export type Payment = {
  id: string; taskId: string; agentId: string; recipient: string | null; amount: Money; status: string;
  protocol: 'fixture' | 'x402' | 'direct-devnet'; signature: string | null; failureCode: string | null;
  createdAt: string; updatedAt: string;
  receipt: { id: string; signature: string; confirmation: string; confirmedAt: string; actualAmountBaseUnits: string; explorerUrl: string } | null;
  approval: { id: string; status: string; expiresAt: string } | null;
};

export type MissionDetail = { mission: Mission; tasks: Task[]; payments: Payment[] };

export type Artifact = { id: string; taskId: string | null; kind: string; mode: 'fixture' | 'live'; content: unknown; createdAt: string };
export type ReportContent = Report;

export type PendingApproval = {
  id: string; missionId: string; intentId: string; status: string; requestedAt: string; expiresAt: string;
  amount: Money; agentName: string; missionObjective: string;
};

export type DirectoryAgent = { id: string; slug: string; name: string; role: string };
