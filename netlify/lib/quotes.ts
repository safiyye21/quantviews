import { RequestError } from './http.js';

export function quoteSettings() {
  return Netlify.env.get('TWELVE_DATA_API_KEY');
}

export type Market = { symbol: string, mic: string };
export type Direction = 'above' | 'below';

export async function twelveDataQuote(market: Market, key: string) {
  const url = new URL('https://api.twelvedata.com/quote');
  url.searchParams.set('symbol', market.symbol);
  if (market.mic) url.searchParams.set('mic_code', market.mic);

  const response = await fetch(url, {
    headers: { Authorization: 'apikey ' + key, Accept: 'application/json' },
    signal: AbortSignal.timeout(7000),
  });

  const data = await response.json().catch(() => null);
  if (!response.ok || !data || data.status === 'error') {
    if (data?.code === 404 || data?.code === 400) throw new RequestError(422, 'This symbol or exchange is unavailable from Twelve Data.');
    throw new RequestError(data?.code === 429 ? 429 : 503, 'Twelve Data could not return a quote. Please try again later.');
  }

  const price = Number(data.close);
  const currency = String(data.currency ?? data.currency_quote ?? market.symbol.split('/')[1] ?? '').toUpperCase();
  if (!Number.isFinite(price) || price <= 0 || price > 1e12 || !/^[A-Z0-9]{2,10}$/.test(currency)) {
    throw new RequestError(422, 'This instrument has no supported quote.');
  }
  return { price, currency, at: new Date() };
}

export function matchesAlert(direction: Direction, threshold: number, price: number) {
  return direction === 'above' ? price >= threshold : price <= threshold;
}
