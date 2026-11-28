import { researchRequestSchema, researchResultSchema, type ResearchResult } from '@agentverse/contracts';
import type { Pool } from '@agentverse/db';
import { createProviderApp, type PaymentCheck } from '@agentverse/provider-kit';
import { firecrawlResearch, type FirecrawlConfig } from './firecrawl.js';

/**
 * Fixture research: placeholder sources on example.com (a reserved documentation
 * domain), titled as simulated. No real page was read and no claim is made.
 */
export function fixtureResearch(brief: string, maxSources: number, now = new Date()): ResearchResult {
  const count = Math.min(3, maxSources);
  return {
    mode: 'fixture',
    summary: `Simulated research for the brief "${brief.slice(0, 160)}". No web search was performed.`,
    sources: Array.from({ length: count }, (_, index) => ({
      id: `S${index + 1}`,
      url: `https://example.com/agentverse-fixture/source-${index + 1}`,
      title: `Simulated source ${index + 1} (fixture)`,
      excerpt: 'Placeholder excerpt. Fixture mode does not retrieve or quote any real web page.',
      retrievedAt: now.toISOString(),
    })),
    limitations: ['Fixture mode: these sources are placeholders, not evidence.'],
  };
}

/** `providerId` defaults to the registry slug; tests may run a separate instance under another slug. */
export function createScoutApp(options: {
  pool: Pool; internalToken: string; mode: 'fixture' | 'live'; providerId?: string;
  contentMode?: 'fixture' | 'live';
  verifyPayment?: (input: { purchaseKey: string; signature: string }) => Promise<PaymentCheck>; firecrawl?: FirecrawlConfig; fetchImpl?: typeof fetch;
}) {
  const contentMode = options.contentMode ?? 'fixture';
  if (contentMode === 'live' && !options.firecrawl?.apiKey) throw new Error('Live SCOUT needs FIRECRAWL_API_KEY');
  return createProviderApp({
    contentMode,
    verifyPayment: options.verifyPayment,
    providerId: options.providerId ?? 'scout',
    capability: 'research',
    path: '/v1/research',
    mode: options.mode,
    pool: options.pool,
    internalToken: options.internalToken,
    requestSchema: researchRequestSchema,
    resultSchema: researchResultSchema,
    fulfill: async (input) => {
      if (contentMode === 'fixture') return fixtureResearch(input.brief, input.maxSources);
      return firecrawlResearch({ brief: input.brief, maxSources: input.maxSources, config: options.firecrawl!, fetchImpl: options.fetchImpl });
    },
  });
}
