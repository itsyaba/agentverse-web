import { parseMissionPlan, type TaskPlan } from '@agentverse/contracts';
import { planTemplateMission } from '@agentverse/orchestration';
import { z } from 'zod';
import { completeJson, type LlmConfig } from './llm.js';

/**
 * The model only refines *what to research and emphasize*. Task structure,
 * capabilities, providers, prices, recipients and permissions are fixed in code.
 */
const modelPlanSchema = z.object({
  researchBrief: z.string().trim().min(10).max(600),
  analysisFocus: z.string().trim().min(3).max(400),
});

const SYSTEM = [
  'You plan research missions for a small business founder.',
  'Available steps are fixed: one web research step, one analysis step, one audio briefing step.',
  'Write a focused web research brief (what public sources to look for) and an analysis focus.',
  'You cannot choose providers, prices, wallets, URLs or permissions. Do not include any.',
  'Reply with JSON only: {"researchBrief": string, "analysisFocus": string}.',
].join(' ');

export type PlanResult = { planner: 'template' | 'model'; tasks: TaskPlan[]; fallbackReason?: string };

export async function planMission(objective: string, llm: LlmConfig | null, fetchImpl?: typeof fetch): Promise<PlanResult> {
  if (!llm) return { ...planTemplateMission(objective), fallbackReason: 'LLM_NOT_CONFIGURED' };
  try {
    const plan = await completeJson({
      config: llm, system: SYSTEM, schema: modelPlanSchema, fetchImpl, maxTokens: 600,
      user: JSON.stringify({ founderObjective: objective.slice(0, 4000) }),
    });
    const tasks: TaskPlan[] = [
      { id: 'research', capability: 'research', input: { brief: plan.researchBrief }, dependsOn: [] },
      { id: 'analysis', capability: 'analysis', input: { objective, focus: plan.analysisFocus }, dependsOn: ['research'] },
      { id: 'audio', capability: 'audio', input: { objective }, dependsOn: ['analysis'] },
    ];
    return { planner: 'model', tasks: parseMissionPlan({ tasks }).tasks };
  } catch (error) {
    // Labeled fallback: the event records planner = 'template'.
    return { ...planTemplateMission(objective), fallbackReason: error instanceof Error ? error.name : 'PLANNER_FAILED' };
  }
}
