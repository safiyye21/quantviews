import type { Config } from '@netlify/functions';
import { coreInstruments, instrumentKind } from '../lib/instruments.js';
import { failure, json, RequestError } from '../lib/http.js';
import { marketSymbol, publicMarketJson, twelveData } from '../lib/market-data.js';

type Listing = {
  symbol: string;
  instrument_name: string;
  exchange: string;
  mic_code?: string;
  instrument_type: string;
  currency?: string;
  country?: string;
};

type LeiRecord = {
  id: string;
  attributes: {
    entity: {
      legalName: { name: string };
      jurisdiction: string;
      status: string;
      legalAddress?: { country?: string };
    };
  };
};

const tradingViewExchanges: Record<string, string> = {
  XNYS: 'NYSE', XNGS: 'NASDAQ', XNMS: 'NASDAQ', XNCM: 'NASDAQ', XNAS: 'NASDAQ',
  ARCX: 'AMEX', XASE: 'AMEX', XLON: 'LSE', XTSE: 'TSX', XTSX: 'TSXV',
  XETR: 'XETR', XPAR: 'EURONEXT', XAMS: 'EURONEXT', XBRU: 'EURONEXT', XLIS: 'EURONEXT',
  XASX: 'ASX', XHKG: 'HKEX', XSWX: 'SIX', XTKS: 'TSE', XJPX: 'TSE',
};

function chartSymbol(listing: Listing) {
  const exchange = Object.hasOwn(tradingViewExchanges, listing.mic_code ?? '') ? tradingViewExchanges[listing.mic_code ?? ''] : '';
  if (exchange && /^[A-Z0-9-]+$/.test(listing.symbol)) return exchange + ':' + listing.symbol;
  const pair = listing.symbol.replace('/', '');
  if (/^[A-Z0-9]+\/[A-Z0-9]+$/.test(listing.symbol)) {
    if (/^forex$/i.test(listing.instrument_type)) return 'FX_IDC:' + pair;
    if (/^(coinbase|bitstamp|binance)$/i.test(listing.exchange)) return listing.exchange.toUpperCase() + ':' + pair;
  }
  return null;
}

async function listings(query: string) {
  let search = query;
  let exchange = '';
  if (/^[A-Z0-9._-]+:[A-Z0-9./_-]+$/i.test(query)) {
    [exchange, search] = query.toUpperCase().split(':');
    if (exchange === 'FX_IDC') exchange = 'FOREX';
  }
  const result = await twelveData('symbol_search', { symbol: search, outputsize: '30' });
  if (!Array.isArray(result.data)) throw new Error('Invalid listing search response.');
  return (result.data as Listing[])
    .filter(item => marketSymbol.test(item.symbol) && item.instrument_name && item.instrument_type
      && (!exchange || (item.symbol === search
        && (item.exchange?.toUpperCase() === exchange || chartSymbol(item)?.startsWith(exchange + ':')))))
    .map(item => ({
      name: item.instrument_name,
      symbol: item.symbol,
      type: item.instrument_type,
      kind: instrumentKind(item.instrument_type),
      source: 'Twelve Data',
      venue: '',
      exchange: item.exchange,
      mic: /^[A-Z0-9]{4}$/.test(item.mic_code ?? '') ? item.mic_code : '',
      currency: item.currency,
      country: item.country,
      chart: chartSymbol(item),
    }));
}

async function coinbaseCatalog(path: 'products' | 'currencies') {
  const response = await fetch('https://api.exchange.coinbase.com/' + path, { signal: AbortSignal.timeout(5000) });
  if (!response.ok) throw new Error('Coinbase Exchange search failed.');
  const data = await response.json();
  if (!Array.isArray(data)) throw new Error('Invalid Coinbase Exchange catalog response.');
  return data;
}

async function cryptoPairs(query: string) {
  if (query.includes(':') && !/^COINBASE:/i.test(query)) return [];
  const term = query.toLowerCase().replace(/^coinbase:/, '').replace(/[^\p{L}\p{N}]/gu, '');
  if (!term) return [];
  const [products, currencies] = await Promise.all([coinbaseCatalog('products'), coinbaseCatalog('currencies')]);
  const pairs = new Set(products.filter(item => item.quote_currency === 'USD' && item.status === 'online'
    && /^[A-Z0-9]{2,12}$/.test(item.base_currency)).map(item => item.base_currency));
  return currencies.flatMap(item => {
    if (!pairs.has(item.id) || typeof item.name !== 'string') return [];
    const code = item.id.toLowerCase();
    const name = item.name.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
    const names = item.id === 'ETH' ? [name, 'ethereum', 'ether'] : [name];
    const rank = [code, code + 'usd', ...names].includes(term) ? 0
      : code.startsWith(term) || name.startsWith(term) ? 1 : name.includes(term) ? 2 : -1;
    if (rank < 0) return [];
    return [{
      name: item.name, symbol: item.id + '/USD', type: 'Digital currency', kind: 'crypto',
      exchange: 'Coinbase', mic: '', currency: 'USD', venue: 'coinbase', source: 'Coinbase Exchange',
      chart: 'COINBASE:' + item.id + 'USD', rank,
    }];
  }).sort((first, second) => first.rank - second.rank).slice(0, 10);
}

async function legalEntities(query: string) {
  const url = new URL('https://api.gleif.org/api/v1/lei-records');
  const filter = /^[A-Z0-9]{20}$/i.test(query) ? 'filter[lei]' : 'filter[entity.legalName]';
  url.searchParams.set(filter, query);
  url.searchParams.set('page[size]', '12');
  const response = await fetch(url, { signal: AbortSignal.timeout(5300) });
  if (!response.ok) throw new Error('LEI search failed.');
  const { data } = await response.json();
  if (!Array.isArray(data)) throw new Error('Invalid LEI search response.');
  return (data as LeiRecord[]).flatMap(({ id, attributes: { entity } }) => {
    if (!/^[A-Z0-9]{20}$/.test(id) || !entity.legalName?.name) return [];
    return [{
      lei: id,
      name: entity.legalName.name,
      jurisdiction: entity.jurisdiction,
      country: entity.legalAddress?.country,
      status: entity.status,
    }];
  });
}

export default async (request: Request) => {
  try {
    if (request.method !== 'GET') return json({ error: 'Method not allowed.' }, 405);
    const query = (new URL(request.url).searchParams.get('q') ?? '').trim();
    if (!query || query.length > 100 || /[\u0000-\u001f]/.test(query)) {
      throw new RequestError(400, 'Enter a company name, ticker or LEI of up to 100 characters.');
    }

    const [market, registry, crypto] = await Promise.allSettled([
      listings(query),
      query.includes(':') ? Promise.resolve([]) : legalEntities(query),
      cryptoPairs(query),
    ]);
    const coinbase = crypto.status === 'fulfilled' ? crypto.value : [];
    const core = coreInstruments(query);
    const coreCharts = new Set<string | null>(core.listings.map(item => item.chart));
    const coreSymbols = new Set(core.listings.map(item => item.symbol.toUpperCase()));
    const providerListings = [
      ...coinbase,
      ...(market.status === 'fulfilled' ? market.value : []),
    ].filter(item => !coreCharts.has(item.chart) && !coreSymbols.has(item.symbol.toUpperCase()));
    const result = {
      listings: [...core.listings, ...providerListings],
      companies: core.companies,
      entities: registry.status === 'fulfilled' ? registry.value : [],
      unavailable: [
        ...(market.status === 'rejected' ? ['Twelve Data'] : []),
        ...(registry.status === 'rejected' ? ['the global LEI registry'] : []),
        ...(crypto.status === 'rejected' ? ['Coinbase Exchange'] : []),
      ],
    };
    return result.unavailable.length ? json(result) : publicMarketJson(result, 900, 'q');
  } catch (error) {
    return failure(error);
  }
};

export const config: Config = {
  path: '/api/instrument-search',
  rateLimit: { aggregateBy: 'ip', windowSize: 60, windowLimit: 20 },
};
