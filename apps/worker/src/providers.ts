import type { z } from 'zod';

export class ProviderCallError extends Error {
  constructor(public readonly code: string, public readonly retriable: boolean, message?: string) {
    super(message ?? code);
    this.name = 'ProviderCallError';
  }
}

/** Only allowlisted origins may be called; registry URLs are data, not trust. */
export function allowedProviderUrl(providerUrl: string, path: string, origins: Set<string>): URL | null {
  let base: URL;
  try {
    base = new URL(providerUrl);
  } catch {
    return null;
  }
  if (!origins.has(base.origin)) return null;
  return new URL(path, base.origin);
}

/** Healthy only if the service identifies as the expected registry agent in the expected mode. */
export async function checkProviderHealth(input: {
  providerUrl: string; slug: string; mode: 'fixture' | 'live'; origins: Set<string>; fetchImpl?: typeof fetch;
}): Promise<'healthy' | 'unknown'> {
  const url = allowedProviderUrl(input.providerUrl, '/health', input.origins);
  if (!url) return 'unknown';
  try {
    const response = await (input.fetchImpl ?? fetch)(url, { signal: AbortSignal.timeout(2000), redirect: 'error' });
    if (!response.ok) return 'unknown';
    const body = await response.json() as { status?: string; providerId?: string; mode?: string };
    return body.status === 'ok' && body.providerId === input.slug && body.mode === input.mode ? 'healthy' : 'unknown';
  } catch {
    return 'unknown';
  }
}

/** Buy one service result. The purchase key (payment intent ID) makes retries return the stored result. */
export async function callProvider<T extends z.ZodType>(input: {
  url: URL; token: string; purchaseKey: string; fixturePayment: boolean; body: unknown;
  resultSchema: T; timeoutMs: number; fetchImpl?: typeof fetch;
}): Promise<{ result: z.infer<T>; replayed: boolean }> {
  let response: Response;
  try {
    response = await (input.fetchImpl ?? fetch)(input.url, {
      method: 'POST',
      redirect: 'error',
      signal: AbortSignal.timeout(input.timeoutMs),
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${input.token}`,
        'idempotency-key': input.purchaseKey,
        ...(input.fixturePayment ? { 'x-fixture-payment': input.purchaseKey } : {}),
      },
      body: JSON.stringify(input.body),
    });
  } catch (error) {
    throw new ProviderCallError('PROVIDER_UNREACHABLE', true, error instanceof Error ? error.message : undefined);
  }
  const body = await response.json().catch(() => null) as { code?: string; result?: unknown } | null;
  if (!response.ok) {
    const code = typeof body?.code === 'string' && /^[A-Z][A-Z0-9_]{1,63}$/.test(body.code) ? body.code : `PROVIDER_HTTP_${response.status}`;
    // 5xx and in-progress are safe to retry with the same purchase key: no new payment is made.
    const retriable = response.status >= 500 || code === 'PURCHASE_IN_PROGRESS';
    throw new ProviderCallError(code, retriable);
  }
  const parsed = input.resultSchema.safeParse(body?.result);
  if (!parsed.success) throw new ProviderCallError('INVALID_PROVIDER_RESULT', false);
  return { result: parsed.data, replayed: response.headers.get('purchase-replayed') === 'true' };
}
