import { isIP } from 'node:net';
import { z } from 'zod';
import type { ResearchResult } from '@agentverse/contracts';

/**
 * Live research through Firecrawl v2 search (`POST /v2/search`, results in `data.web`).
 * Returned page text is untrusted data: it is cleaned, truncated and passed on
 * as excerpts only. URLs are re-validated before they can become citations.
 */
export type FirecrawlConfig = { apiKey: string; baseUrl?: string; timeoutMs?: number };

const searchResponseSchema = z.object({
  success: z.literal(true),
  data: z.object({
    web: z.array(z.object({
      url: z.string(),
      title: z.string().nullish(),
      description: z.string().nullish(),
      markdown: z.string().nullish(),
    })).default([]),
  }),
});

export class ResearchError extends Error {
  constructor(public readonly code: 'RESEARCH_UNAVAILABLE' | 'RESEARCH_BAD_RESPONSE', message: string) {
    super(message);
    this.name = 'ResearchError';
  }
}

const PRIVATE_HOST = /^(localhost|.*\.localhost|.*\.local|.*\.internal|metadata\.google\.internal)$/i;

/** Public http(s) URL without credentials, IP literals or local hostnames; fragment and tracking params dropped. */
export function normalizePublicUrl(raw: string): string | null {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return null;
  }
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) return null;
  const host = url.hostname.replace(/^\[|\]$/g, '');
  if (isIP(host) || PRIVATE_HOST.test(host) || !host.includes('.')) return null;
  url.hash = '';
  for (const key of [...url.searchParams.keys()]) {
    if (/^(utm_|fbclid|gclid)/i.test(key)) url.searchParams.delete(key);
  }
  return url.toString();
}

/** Plain text excerpt: markdown/HTML stripped, whitespace collapsed, length capped. */
export function cleanExcerpt(text: string, max = 1000): string {
  const plain = text
    .replace(/<[^>]*>/g, ' ')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/[#>*_`|~]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return plain.length > max ? `${plain.slice(0, max - 1).trimEnd()}…` : plain;
}

export async function firecrawlResearch(input: {
  brief: string; maxSources: number; config: FirecrawlConfig; fetchImpl?: typeof fetch; now?: Date;
}): Promise<ResearchResult> {
  const base = (input.config.baseUrl ?? 'https://api.firecrawl.dev').replace(/\/+$/, '');
  const limit = Math.min(5, Math.max(1, input.maxSources));
  let response: Response;
  try {
    response = await (input.fetchImpl ?? fetch)(`${base}/v2/search`, {
      method: 'POST',
      redirect: 'error',
      signal: AbortSignal.timeout(input.config.timeoutMs ?? 45_000),
      headers: { 'content-type': 'application/json', authorization: `Bearer ${input.config.apiKey}` },
      body: JSON.stringify({
        query: input.brief.slice(0, 500),
        // Ask for a few extra results: some are dropped by URL validation or dedupe.
        limit: limit + 3,
        sources: ['web'],
        timeout: 30_000,
        scrapeOptions: { formats: ['markdown'], onlyMainContent: true, timeout: 20_000 },
      }),
    });
  } catch (error) {
    throw new ResearchError('RESEARCH_UNAVAILABLE', error instanceof Error ? error.message : 'request failed');
  }
  if (!response.ok) throw new ResearchError('RESEARCH_UNAVAILABLE', `Firecrawl HTTP ${response.status}`);
  const parsed = searchResponseSchema.safeParse(await response.json().catch(() => null));
  if (!parsed.success) throw new ResearchError('RESEARCH_BAD_RESPONSE', 'Unexpected Firecrawl response');

  const retrievedAt = (input.now ?? new Date()).toISOString();
  const seen = new Set<string>();
  const sources: ResearchResult['sources'] = [];
  let dropped = 0;
  for (const item of parsed.data.data.web) {
    const url = normalizePublicUrl(item.url);
    const excerpt = cleanExcerpt(item.markdown || item.description || '');
    const key = url && new URL(url).host + new URL(url).pathname.replace(/\/$/, '');
    if (!url || !key || seen.has(key) || excerpt.length < 20) {
      dropped += 1;
      continue;
    }
    seen.add(key);
    sources.push({
      id: `S${sources.length + 1}`,
      url,
      title: cleanExcerpt(item.title || new URL(url).hostname, 300) || new URL(url).hostname,
      excerpt,
      retrievedAt,
    });
    if (sources.length === limit) break;
  }
  const limitations = [
    'Excerpts are automated extracts of public pages and may be incomplete or out of date.',
    ...(dropped ? [`${dropped} result(s) were skipped (invalid URL, duplicate or no usable text).`] : []),
    ...(sources.length === 0 ? ['No usable public sources were found for this brief.'] : []),
  ];
  return {
    mode: 'live',
    summary: sources.length
      ? `Found ${sources.length} public source(s) for: ${input.brief.slice(0, 200)}`
      : `No usable public sources found for: ${input.brief.slice(0, 200)}`,
    sources,
    limitations,
  };
}
