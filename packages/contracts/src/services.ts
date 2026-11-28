import { z } from 'zod';

/** Request/response envelopes for paid provider services and ATLAS's report. */

export const sourceSchema = z.object({
  id: z.string().regex(/^S[1-9]$/),
  url: z.url({ protocol: /^https?$/ }),
  title: z.string().trim().min(1).max(300),
  excerpt: z.string().trim().min(1).max(1200),
  retrievedAt: z.iso.datetime(),
});

export const researchRequestSchema = z.object({
  schemaVersion: z.literal(1),
  requestId: z.string().min(1).max(120),
  brief: z.string().trim().min(10).max(2000),
  maxSources: z.number().int().min(1).max(5).default(5),
});

export const researchResultSchema = z.object({
  mode: z.enum(['fixture', 'live']),
  summary: z.string().trim().min(1).max(2000),
  sources: z.array(sourceSchema).max(5),
  limitations: z.array(z.string().max(500)).max(10),
});

export const audioRequestSchema = z.object({
  schemaVersion: z.literal(1),
  requestId: z.string().min(1).max(120),
  script: z.string().trim().min(20).max(2500),
});

export const audioResultSchema = z.object({
  mode: z.enum(['fixture', 'live']),
  characters: z.number().int().nonnegative(),
  /** Null when no audio was produced. A fixture never pretends to have audio. */
  audio: z.object({
    storagePath: z.string().regex(/^[a-z0-9/_.-]{1,300}$/),
    mimeType: z.literal('audio/mpeg'),
    bytes: z.number().int().positive(),
    sha256: z.string().regex(/^[0-9a-f]{64}$/),
    durationSeconds: z.number().positive().nullable(),
  }).nullable(),
  note: z.string().max(300).optional(),
});

const sourceIds = z.array(z.string().regex(/^S[1-9]$/)).max(5);

export const reportSchema = z.object({
  mode: z.enum(['fixture', 'live']),
  executiveSummary: z.string().trim().min(1).max(2000),
  competitors: z.array(z.object({ name: z.string().max(120), note: z.string().max(500), sourceIds })).max(8),
  opportunities: z.array(z.object({ text: z.string().max(500), sourceIds })).max(8),
  recommendations: z.array(z.object({
    text: z.string().max(500),
    /** 'source' claims cite evidence; 'suggestion' is ATLAS's own reasoning and must be labeled as such. */
    basis: z.enum(['source', 'suggestion']),
    sourceIds,
  })).max(8),
  limitations: z.array(z.string().max(500)).max(10),
  sources: z.array(z.object({ id: z.string(), url: z.string(), title: z.string() })).max(5),
  narrationScript: z.string().trim().min(20).max(2500),
});

export type Source = z.infer<typeof sourceSchema>;
export type ResearchRequest = z.input<typeof researchRequestSchema>;
export type ResearchResult = z.infer<typeof researchResultSchema>;
export type AudioRequest = z.infer<typeof audioRequestSchema>;
export type AudioResult = z.infer<typeof audioResultSchema>;
export type Report = z.infer<typeof reportSchema>;

/** Reject a report that cites a source it does not include, or a 'source' claim without citations. */
export function assertReportCitations(report: Report): Report {
  const known = new Set(report.sources.map((source) => source.id));
  const cited = [
    ...report.competitors.flatMap((item) => item.sourceIds),
    ...report.opportunities.flatMap((item) => item.sourceIds),
    ...report.recommendations.flatMap((item) => item.sourceIds),
  ];
  const unknown = cited.filter((sourceId) => !known.has(sourceId));
  if (unknown.length) throw new Error(`Report cites unknown sources: ${[...new Set(unknown)].join(', ')}`);
  if (report.recommendations.some((item) => item.basis === 'source' && item.sourceIds.length === 0)) {
    throw new Error('Source-based recommendation without a citation');
  }
  return report;
}
