import { randomUUID } from 'node:crypto';
import type { ErrorRequestHandler, RequestHandler } from 'express';
import { toDbPolicyError } from '@agentverse/db';
import { ZodError } from 'zod';

export class ApiError extends Error {
  constructor(public readonly status: number, public readonly code: string, message?: string) {
    super(message ?? code);
    this.name = 'ApiError';
  }
}

export const notFound = (what = 'Resource') => new ApiError(404, 'NOT_FOUND', `${what} not found`);

export const requestId: RequestHandler = (request, response, next) => {
  const incoming = request.header('x-request-id');
  const id = incoming && /^[A-Za-z0-9._-]{8,80}$/.test(incoming) ? incoming : randomUUID();
  response.locals.requestId = id;
  response.setHeader('x-request-id', id);
  next();
};

/** Database policy codes that mean "not found" rather than "conflict". */
const notFoundCodes = new Set(['MISSION_NOT_FOUND', 'TASK_NOT_FOUND', 'INTENT_NOT_FOUND', 'APPROVAL_NOT_FOUND']);

export const errorHandler: ErrorRequestHandler = (error, _request, response, _next) => {
  void _next;
  const id = String(response.locals.requestId ?? 'unknown');
  const send = (status: number, code: string, message: string) =>
    response.status(status).json({ code, message, requestId: id });

  if (error instanceof ApiError) return send(error.status, error.code, error.message);
  if (error instanceof ZodError) {
    const first = error.issues[0];
    return send(400, 'VALIDATION_FAILED', first ? `${first.path.join('.') || 'body'}: ${first.message}` : 'Invalid request');
  }
  if (error && typeof error === 'object' && 'type' in error && error.type === 'entity.parse.failed') {
    return send(400, 'INVALID_JSON', 'Request body is not valid JSON');
  }
  if (error && typeof error === 'object' && 'type' in error && error.type === 'entity.too.large') {
    return send(413, 'BODY_TOO_LARGE', 'Request body is too large');
  }
  const policy = toDbPolicyError(error);
  if (policy) {
    return notFoundCodes.has(policy.code)
      ? send(404, 'NOT_FOUND', 'Resource not found')
      : send(409, policy.code, policy.code);
  }
  process.stderr.write(`${JSON.stringify({ level: 'error', requestId: id, error: error instanceof Error ? error.message : String(error) })}\n`);
  return send(500, 'INTERNAL', 'Unexpected server error');
};
