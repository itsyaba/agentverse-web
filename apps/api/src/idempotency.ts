import { createHash } from 'node:crypto';
import type { RequestHandler } from 'express';
import type { Pool } from '@agentverse/db';
import { ApiError } from './http.js';
import { userIdOf } from './auth.js';

/**
 * POST routes require an Idempotency-Key. A repeat with the same key and body
 * replays the stored response; the same key with a different body is rejected.
 * Server errors (5xx) release the key so the client may retry.
 */
export function idempotency(pool: Pool): RequestHandler {
  return async (request, response, next) => {
    if (request.method !== 'POST') return next();
    const key = request.header('idempotency-key');
    if (!key || !/^[A-Za-z0-9:._-]{8,200}$/.test(key)) {
      return next(new ApiError(400, 'IDEMPOTENCY_KEY_REQUIRED', 'Send an Idempotency-Key header (8-200 characters)'));
    }
    const userId = userIdOf(response.locals);
    const route = `${request.method} ${request.baseUrl}${request.path}`;
    const requestHash = createHash('sha256').update(route).update('\n').update(JSON.stringify(request.body ?? null)).digest('hex');

    const inserted = await pool.query(
      `insert into public.api_idempotency_keys (user_id, key, route, request_hash)
       values ($1, $2, $3, $4) on conflict do nothing`,
      [userId, key, route, requestHash],
    );
    if (inserted.rowCount === 0) {
      const { rows } = await pool.query<{ request_hash: string; route: string; response_status: number | null; response_body: unknown }>(
        'select request_hash, route, response_status, response_body from public.api_idempotency_keys where user_id = $1 and key = $2',
        [userId, key],
      );
      const stored = rows[0];
      if (!stored || stored.request_hash !== requestHash) {
        return next(new ApiError(409, 'IDEMPOTENCY_KEY_REUSED', 'This Idempotency-Key was used for a different request'));
      }
      if (stored.response_status === null) {
        return next(new ApiError(409, 'REQUEST_IN_PROGRESS', 'The original request is still being processed'));
      }
      response.setHeader('idempotent-replayed', 'true');
      return response.status(stored.response_status).json(stored.response_body);
    }

    const originalJson = response.json.bind(response);
    response.json = (body: unknown) => {
      const status = response.statusCode;
      const persist = status >= 500
        ? pool.query('delete from public.api_idempotency_keys where user_id = $1 and key = $2', [userId, key])
        : pool.query(
          'update public.api_idempotency_keys set response_status = $3, response_body = $4 where user_id = $1 and key = $2',
          [userId, key, status, JSON.stringify(body)],
        );
      persist.then(() => originalJson(body), (error: unknown) => next(error));
      return response;
    };
    next();
  };
}
