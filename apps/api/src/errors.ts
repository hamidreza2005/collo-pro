import type { ApiError } from '@collo-pro/core';
import type { Context } from 'hono';
import { HTTPException } from 'hono/http-exception';
import type { ContentfulStatusCode } from 'hono/utils/http-status';
import { ZodError } from 'zod';

export class NotFoundError extends Error {}

export class ConflictError extends Error {
  constructor(readonly existingId: string) {
    super('A card with this phrase already exists');
  }
}

export function errorBody(error: ApiError['error'], message: string): ApiError {
  return { success: false, error, message };
}

function send(c: Context, status: ContentfulStatusCode, error: ApiError['error'], message: string) {
  return c.json(errorBody(error, message), status);
}

export function handleError(err: Error, c: Context) {
  if (err instanceof ZodError) {
    const message = err.issues.map((i) => `${i.path.join('.') || 'body'}: ${i.message}`).join('; ');
    return send(c, 400, 'validation_error', message);
  }
  if (err instanceof SyntaxError) return send(c, 400, 'validation_error', 'Request body is not valid JSON');
  if (err instanceof NotFoundError) return send(c, 404, 'not_found', err.message);
  if (err instanceof ConflictError) {
    return c.json({ ...errorBody('conflict', err.message), existingId: err.existingId }, 409);
  }
  if (err instanceof HTTPException) {
    if (err.status === 401) return send(c, 401, 'unauthorized', 'Missing or invalid bearer token');
    if (err.status === 429) return send(c, 429, 'rate_limited', 'Too many requests, try again in a minute');
    if (err.status === 400) return send(c, 400, 'validation_error', err.message);
  }
  console.error(err);
  return send(c, 500, 'internal_error', 'Something went wrong on the server');
}

export function handleNotFound(c: Context) {
  return send(c, 404, 'not_found', `No route for ${c.req.method} ${new URL(c.req.url).pathname}`);
}
