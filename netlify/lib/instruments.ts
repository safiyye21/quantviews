type MarketKind = 'listed' | 'commodity' | 'crypto' | 'forex';

type MarketInstrument = {
  name: string;
  symbol: string;
  type: string;
  kind: MarketKind;
  chart: string;
  exchange: string;
  mic: string;
  currency: string;
  source: string;
  venue?: string;
  aliases: string[];
};

type PrivateCompany = {
  name: string;
  type: 'Private company';
  source: string;
  website: string;
  aliases: string[];
};

const directory: (MarketInstrument | PrivateCompany)[] = [
  {
    name: 'NVIDIA Corporation', symbol: 'NVDA', type: 'Common stock', kind: 'listed',
    chart: 'NASDAQ:NVDA', exchange: 'NASDAQ', mic: 'XNGS', currency: 'USD',
    source: 'QuantView directory', aliases: ['NVIDIA', 'NVIDIA Corporation', 'NVDA'],
  },
  {
    name: 'Anthropic', type: 'Private company', source: 'QuantView directory',
    website: 'https://www.anthropic.com/', aliases: ['Anthropic', 'Anthropic PBC'],
  },
  {
    name: 'Gold', symbol: 'XAU/USD', type: 'Commodity', kind: 'commodity',
    chart: 'OANDA:XAUUSD', exchange: '', mic: '', currency: 'USD',
    source: 'QuantView directory', aliases: ['Gold', 'XAU', 'XAUUSD', 'XAU/USD'],
  },
  {
    name: 'Bitcoin', symbol: 'BTC/USD', type: 'Cryptocurrency', kind: 'crypto',
    chart: 'COINBASE:BTCUSD', exchange: 'Coinbase', mic: '', currency: 'USD',
    source: 'QuantView directory', venue: 'coinbase', aliases: ['Bitcoin', 'BTC', 'BTCUSD', 'BTC/USD'],
  },
  {
    name: 'Euro / US Dollar', symbol: 'EUR/USD', type: 'Forex', kind: 'forex',
    chart: 'FX_IDC:EURUSD', exchange: '', mic: '', currency: 'USD',
    source: 'QuantView directory', aliases: ['EUR/USD', 'EURUSD', 'Euro', 'Euro US Dollar'],
  },
];

function normalize(value: string) {
  return value.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^a-z0-9]/g, '');
}

export function coreInstruments(query: string) {
  const term = normalize(query);
  if (!term) return { listings: [] as MarketInstrument[], companies: [] as PrivateCompany[] };

  const matches = directory.filter(item =>
    [item.name, ...item.aliases, ...('symbol' in item ? [item.symbol, item.chart] : [])]
      .some(value => normalize(value) === term));

  return {
    listings: matches.filter((item): item is MarketInstrument => 'symbol' in item),
    companies: matches.filter((item): item is PrivateCompany => !('symbol' in item)),
  };
}

export function instrumentKind(type: string): MarketKind {
  if (/digital currency|crypto/i.test(type)) return 'crypto';
  if (/forex|foreign exchange/i.test(type)) return 'forex';
  if (/commodity|metal|energy/i.test(type)) return 'commodity';
  return 'listed';
}
