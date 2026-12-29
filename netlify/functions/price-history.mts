import type { Config } from '@netlify/functions';
import { failure, json, RequestError } from '../lib/http.js';
import { marketSymbol, publicMarketJson, twelveData } from '../lib/market-data.js';

type Bar = { date: string; high: number; low: number; close: number; volume?: number };

function cleanBars(bars: Bar[]) {
  const valid = bars.filter(({ date, high, low, close, volume }) => /^\d{4}-\d{2}-\d{2}$/.test(date)
    && [high, low, close].every(Number.isFinite) && (volume === undefined || (Number.isFinite(volume) && volume >= 0))
    && low > 0 && low <= close && close <= high);
  if (!valid.length) throw new RequestError(422, 'No daily price history is available for this instrument.');
  const unique = new Map(valid.map(bar => [bar.date, bar]));
  return [...unique.values()].sort((a, b) => a.date.localeCompare(b.date));
}

function historyRequest(symbol: string, mic: string, exchange: string) {
  return twelveData('time_series', {
    symbol,
    ...(mic ? { mic_code: mic } : exchange ? { exchange } : {}),
    interval: '1day',
    outputsize: '1000',
  });
}

function barsFrom(data: { values?: unknown; meta?: { currency?: string; currency_quote?: string } }) {
  if (!Array.isArray(data.values)) throw new RequestError(422, 'No daily price history is available for this instrument.');
  const bars = data.values.map((row: Record<string, unknown>) => {
    const volume = row.volume == null ? undefined : Number(row.volume);
    return {
      date: String(row.datetime).slice(0, 10),
      high: Number(row.high),
      low: Number(row.low),
      close: Number(row.close),
      ...(volume !== undefined && Number.isFinite(volume) && volume >= 0 ? { volume } : {}),
    };
  });
  return { bars: cleanBars(bars), source: 'Twelve Data', currency: data.meta?.currency ?? data.meta?.currency_quote };
}

async function marketHistory(symbol: string, mic: string, exchange: string) {
  try {
    return barsFrom(await historyRequest(symbol, mic, exchange));
  } catch (error) {
    if (!(error instanceof RequestError) || error.status !== 422 || (!mic && !exchange)) throw error;
    return barsFrom(await historyRequest(symbol, '', ''));
  }
}

async function coinbaseHistory(symbol: string) {
  const product = symbol.replace('/', '-');
  const response = await fetch('https://api.exchange.coinbase.com/products/' + product + '/candles?granularity=86400', {
    signal: AbortSignal.timeout(5500),
  });
  if (!response.ok) throw new RequestError(503, 'Coinbase daily prices are temporarily unavailable.');
  const rows = await response.json();
  if (!Array.isArray(rows)) throw new RequestError(503, 'Coinbase daily prices are temporarily unavailable.');
  const today = new Date().toISOString().slice(0, 10);
  const bars = rows.map(([time, low, high, , close, volume]: number[]) => ({
    date: new Date(time * 1000).toISOString().slice(0, 10), high, low, close, volume,
  })).filter((bar: Bar) => bar.date < today);
  return { bars: cleanBars(bars).slice(-250), source: 'Coinbase Exchange', currency: 'USD' };
}

export default async (request: Request) => {
  try {
    if (request.method !== 'GET') return json({ error: 'Method not allowed.' }, 405);
    const params = new URL(request.url).searchParams;
    const symbol = (params.get('symbol') ?? '').trim().toUpperCase();
    const mic = (params.get('mic') ?? '').trim().toUpperCase();
    if (!marketSymbol.test(symbol) || (mic && !/^[A-Z0-9]{4}$/.test(mic))) {
      throw new RequestError(400, 'Enter a valid market symbol and exchange code.');
    }
    const exchange = (params.get('exchange') ?? '').trim().toUpperCase();
    if ((exchange && !/^[A-Z0-9._ -]{1,24}$/.test(exchange)) || (mic && exchange)) {
      throw new RequestError(400, 'Enter a valid market exchange.');
    }
    const venue = params.get('venue') ?? '';
    if (venue && (venue !== 'coinbase' || !/^[A-Z0-9]{2,12}\/USD$/.test(symbol) || mic || exchange)) {
      throw new RequestError(400, 'Enter a valid Coinbase USD pair.');
    }
    let data;
    if (venue) {
      try {
        data = await coinbaseHistory(symbol);
      } catch (error) {
        if (!(error instanceof RequestError)) throw error;
        data = await marketHistory(symbol, '', '');
        data = { ...data, source: data.source + ' (Coinbase was unavailable)' };
      }
    } else {
      data = await marketHistory(symbol, mic, exchange);
    }
    return publicMarketJson(data, 900, 'symbol|mic|exchange|venue');
  } catch (error) {
    return failure(error);
  }
};

export const config: Config = {
  path: '/api/price-history',
  rateLimit: { aggregateBy: 'ip', windowSize: 60, windowLimit: 24 },
};
