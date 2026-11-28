import type { RequestHandler } from 'express';
import { createRemoteJWKSet, jwtVerify } from 'jose';
import { ApiError } from './http.js';

export type VerifyToken = (token: string) => Promise<{ userId: string }>;

/** Verify Supabase Auth access tokens against the project's published signing keys. */
export function createSupabaseTokenVerifier(supabaseUrl: string): VerifyToken {
  const base = supabaseUrl.replace(/\/$/, '');
  const jwks = createRemoteJWKSet(new URL(`${base}/auth/v1/.well-known/jwks.json`));
  return async (token) => {
    const { payload } = await jwtVerify(token, jwks, { issuer: `${base}/auth/v1`, audience: 'authenticated' });
    if (payload.role !== 'authenticated' || typeof payload.sub !== 'string') throw new Error('Not a user token');
    return { userId: payload.sub };
  };
}

export function requireUser(verify: VerifyToken): RequestHandler {
  return async (request, response, next) => {
    const header = request.header('authorization');
    const token = header?.startsWith('Bearer ') ? header.slice(7).trim() : undefined;
    if (!token) return next(new ApiError(401, 'UNAUTHENTICATED', 'Missing bearer token'));
    try {
      response.locals.userId = (await verify(token)).userId;
      next();
    } catch {
      next(new ApiError(401, 'UNAUTHENTICATED', 'Invalid or expired token'));
    }
  };
}

export function userIdOf(locals: Record<string, unknown>): string {
  const id = locals.userId;
  if (typeof id !== 'string') throw new ApiError(401, 'UNAUTHENTICATED', 'Not signed in');
  return id;
}
