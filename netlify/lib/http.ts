import { AuthError, verifyRequestOrigin } from '@netlify/identity';

export class RequestError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

export function json(data: unknown, status = 200) {
  return Response.json(data, {
    status,
    headers: { 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' },
  });
}

export function checkOrigin(request: Request) {
  try {
    verifyRequestOrigin(request);
  } catch (error) {
    if (error instanceof AuthError) throw new RequestError(403, 'This request must come from QuantView.');
    throw error;
  }
}

export async function objectBody(request: Request): Promise<Record<string, unknown>> {
  if (!/^application\/json(?:\s*;|$)/i.test(request.headers.get('content-type') ?? '')) {
    throw new RequestError(415, 'Send this request as JSON.');
  }
  const raw = await request.text();
  if (raw.length > 12_000) throw new RequestError(413, 'This request is too large.');
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    throw new RequestError(400, 'Enter valid request data.');
  }
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new RequestError(400, 'Enter valid request data.');
  }
  return value as Record<string, unknown>;
}

export function text(value: unknown, label: string, max: number, min = 1) {
  const result = typeof value === 'string' ? value.trim() : '';
  if (result.length < min || result.length > max || result.includes('\0')) {
    throw new RequestError(400, `Enter a valid ${label}.`);
  }
  return result;
}

export function failure(error: unknown) {
  if (error instanceof RequestError) return json({ error: error.message }, error.status);
  console.error('QuantView request failed', error instanceof Error ? error.name : 'Unknown error');
  return json({ error: 'This service is temporarily unavailable. Please try again.' }, 503);
}
