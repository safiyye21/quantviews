import { RequestError } from './http.js';
import { quoteSettings } from './quotes.js';

export const marketSymbol = /^[A-Z0-9][A-Z0-9./_-]{0,29}$/;

export async function twelveData(path: 'symbol_search' | 'time_series', params: Record<string, string>) {
  const key = quoteSettings();
  if (!key) throw new RequestError(503, 'The market data feed is unavailable.');

  const url = new URL('https://api.twelvedata.com/' + path);
  url.search = new URLSearchParams(params).toString();
  const response = await fetch(url, {
    headers: { Authorization: 'apikey ' + key, Accept: 'application/json' },
    signal: AbortSignal.timeout(6500),
  });
  const result = await response.json();
  if (response.status === 429 || result?.code === 429) {
    throw new RequestError(429, 'The market data feed is busy. Try again shortly.');
  }
  if (result?.code === 404 || result?.code === 400 || result?.code === 403) {
    throw new RequestError(422, 'The market data feed does not offer this instrument or history.');
  }
  if (!response.ok || !result || result.status === 'error') {
    throw new RequestError(503, 'The market data feed is unavailable.');
  }
  return result;
}

export function publicMarketJson(result: unknown, seconds: number, query: string) {
  return Response.json(result, {
    headers: {
      'Cache-Control': 'no-cache',
      'Netlify-CDN-Cache-Control': 'public, durable, max-age=' + seconds,
      'Netlify-Vary': 'query=' + query,
      'X-Content-Type-Options': 'nosniff',
    },
  });
}
