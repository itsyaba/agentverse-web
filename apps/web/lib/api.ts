'use client';

import { supabase } from './supabase';

export class ApiRequestError extends Error {
  constructor(public readonly status: number, public readonly code: string, message: string) {
    super(message);
    this.name = 'ApiRequestError';
  }
}

const base = () => (process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000').replace(/\/$/, '');

async function token(): Promise<string> {
  const { data } = await supabase().auth.getSession();
  const accessToken = data.session?.access_token;
  if (!accessToken) throw new ApiRequestError(401, 'UNAUTHENTICATED', 'Sign in again');
  return accessToken;
}

async function request(path: string, init: { method?: string; body?: unknown; idempotencyKey?: string } = {}): Promise<Response> {
  const headers: Record<string, string> = { authorization: `Bearer ${await token()}` };
  if (init.body !== undefined) headers['content-type'] = 'application/json';
  if (init.idempotencyKey) headers['idempotency-key'] = init.idempotencyKey;
  let response: Response;
  try {
    response = await fetch(`${base()}${path}`, {
      method: init.method ?? 'GET', headers, cache: 'no-store',
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
    });
  } catch {
    throw new ApiRequestError(0, 'API_UNREACHABLE', 'The API is not reachable');
  }
  if (!response.ok) {
    const body = await response.json().catch(() => null) as { code?: string; message?: string } | null;
    throw new ApiRequestError(response.status, body?.code ?? `HTTP_${response.status}`, body?.message ?? response.statusText);
  }
  return response;
}

export async function apiGet<T>(path: string): Promise<T> {
  return await (await request(path)).json() as T;
}

/**
 * Every POST carries an Idempotency-Key. Callers create one key per user intent and reuse it
 * when retrying that same intent, so a double click or a retry never repeats the action.
 */
export async function apiPost<T>(path: string, body: unknown, idempotencyKey: string): Promise<T> {
  return await (await request(path, { method: 'POST', body, idempotencyKey })).json() as T;
}

export async function apiBlob(path: string): Promise<Blob> {
  return await (await request(path)).blob();
}

export const newIdempotencyKey = () => crypto.randomUUID();
