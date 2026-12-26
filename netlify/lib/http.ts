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

export function failure(error: unknown) {
  if (error instanceof RequestError) return json({ error: error.message }, error.status);
  console.error('QuantView request failed', error instanceof Error ? error.name : 'Unknown error');
  return json({ error: 'This service is temporarily unavailable. Please try again.' }, 503);
}
