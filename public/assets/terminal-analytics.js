import { indicators, readDailyCsv } from './indicators.js?v=1';

const status = document.querySelector('#analytics-status');
const title = document.querySelector('#analytics-instrument');
const metrics = document.querySelector('#indicator-metrics');
const upload = document.querySelector('#analytics-file');
const number = new Intl.NumberFormat('en-GB', { maximumFractionDigits: 8 });
let pending;

function begin() {
  pending?.abort();
  pending = new AbortController();
  metrics.hidden = true;
  return pending.signal;
}

function show(bars, source) {
  const data = indicators(bars);
  for (const value of metrics.querySelectorAll('[data-indicator]')) {
    const amount = data[value.dataset.indicator];
    value.textContent = Number.isFinite(amount) ? number.format(amount) + (value.hasAttribute('data-percent') ? '%' : '') : '—';
  }
  status.textContent = source + ' · ' + bars.length + ' daily bars · Latest ' + bars.at(-1).date
    + (bars.length < 50 ? ' · Some lookbacks need more history.' : '');
  metrics.hidden = false;
}

const exchangeMic = {
  NYSE: 'XNYS', LSE: 'XLON', TSX: 'XTSE', TSXV: 'XTSX',
  XETR: 'XETR', HKEX: 'XHKG', ASX: 'XASX', SIX: 'XSWX',
};
const mapped = {
  'OANDA:XAUUSD': 'XAU/USD', 'OANDA:XAGUSD': 'XAG/USD', 'FX_IDC:EURUSD': 'EUR/USD',
  'FOREXCOM:SPXUSD': 'SPX', 'FOREXCOM:NSXUSD': 'NDX',
};

export function analyticsMarket(chart) {
  const [exchange, ticker] = chart.split(':');
  const crypto = ['BITSTAMP', 'COINBASE', 'BINANCE'].includes(exchange);
  const pair = crypto ? /^([A-Z0-9]{2,12}?)(USDT|USDC|USD|GBP|EUR|BTC|ETH)$/.exec(ticker)
    : exchange === 'FX_IDC' ? /^([A-Z]{3})([A-Z]{3})$/.exec(ticker) : null;
  const venue = exchange === 'COINBASE' && pair?.[2] === 'USD' ? 'coinbase' : '';
  return {
    symbol: pair ? pair[1] + '/' + pair[2] : mapped[chart] ?? ticker,
    mic: exchangeMic[exchange],
    exchange: exchange === 'NASDAQ' || (crypto && pair && !venue) ? exchange : '',
    venue,
    label: chart,
  };
}

export async function loadAnalytics(market) {
  const signal = begin();
  upload.value = '';
  title.textContent = market.label;
  status.textContent = 'Loading daily prices…';
  const filters = new URLSearchParams({ symbol: market.symbol });
  if (market.mic) filters.set('mic', market.mic);
  else if (market.exchange && !market.venue) filters.set('exchange', market.exchange);
  if (market.venue) filters.set('venue', market.venue);
  try {
    let response = await fetch('/api/price-history?' + filters, { signal });
    if (!response.ok && market.label === 'BITSTAMP:BTCUSD') {
      response = await fetch('/api/price-history?symbol=BTC%2FUSD&venue=coinbase', { signal });
    }
    const result = await response.json();
    if (!response.ok) throw new Error(result.error);
    if (!signal.aborted) show(result.bars, result.source);
  } catch (error) {
    if (!signal.aborted) {
      status.textContent = (error instanceof TypeError || error instanceof SyntaxError
        ? 'Daily prices could not be loaded.' : error.message) + ' You can import a CSV below.';
    }
  }
}

upload.addEventListener('change', async () => {
  const file = upload.files[0];
  if (!file) return;
  const signal = begin();
  title.textContent = 'Imported daily prices';
  status.textContent = 'Reading ' + file.name + '…';
  try {
    if (file.size > 500_000) throw new Error('Choose a CSV under 500 KB.');
    const bars = readDailyCsv(await file.text());
    if (!signal.aborted) show(bars, file.name);
  } catch (error) {
    if (!signal.aborted) status.textContent = error.message;
  }
});
