import { indicators, readDailyCsv } from './indicators.js?v=2';
import { hideOscillators, showOscillators } from './oscillator-charts.js?v=1';

const status = document.querySelector('#analytics-status');
const title = document.querySelector('#analytics-instrument');
const metrics = document.querySelector('#indicator-metrics');
const oscillatorStatus = document.querySelector('#oscillator-status');
const upload = document.querySelector('#analytics-file');
const number = new Intl.NumberFormat('en-GB', { maximumFractionDigits: 8 });
const oscillatorNumber = new Intl.NumberFormat('en-GB', { maximumSignificantDigits: 5, notation: 'standard' });
let pending;

function setStatus(message) {
  status.textContent = message;
  oscillatorStatus.textContent = title.textContent + ' · ' + message;
}

function begin(label, message) {
  pending?.abort();
  pending = new AbortController();
  metrics.hidden = true;
  hideOscillators();
  title.textContent = label;
  setStatus(message);
  return pending.signal;
}

function show(bars, source) {
  const { oscillators, ...summary } = indicators(bars);
  for (const value of metrics.querySelectorAll('[data-indicator]')) {
    const indicator = value.dataset.indicator;
    const amount = oscillators[indicator]?.at(-1) ?? summary[indicator];
    value.textContent = Number.isFinite(amount) ? number.format(amount) + (value.hasAttribute('data-percent') ? '%' : '') : '—';
  }
  status.textContent = source + ' · ' + bars.length + ' daily bars · Latest ' + bars.at(-1).date
    + (bars.length < 50 ? ' · Some lookbacks need more history.' : '');
  const visibleBars = bars.slice(-90);
  oscillatorStatus.textContent = title.textContent + ' · ' + source + ' · Last ' + visibleBars.length + ' daily bars';
  showOscillators(visibleBars, oscillators, oscillatorNumber);
  metrics.hidden = false;
}

const exchangeMic = {
  NYSE: 'XNYS', LSE: 'XLON', TSX: 'XTSE', TSXV: 'XTSX',
  XETR: 'XETR', HKEX: 'XHKG', ASX: 'XASX', SIX: 'XSWX', TSE: 'XTKS',
  EURONEXT: 'XPAR', AMEX: 'XASE',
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
  const signal = begin(market.label, 'Loading daily prices…');
  upload.value = '';
  const filters = new URLSearchParams({ symbol: market.symbol });
  if (market.mic) filters.set('mic', market.mic);
  else if (market.exchange && !market.venue) filters.set('exchange', market.exchange);
  if (market.venue) filters.set('venue', market.venue);
  try {
    let response = await fetch('/api/price-history?' + filters, { signal });
    if (!response.ok && (market.label === 'BITSTAMP:BTCUSD' || market.symbol === 'BTC/USD')) {
      response = await fetch('/api/price-history?symbol=BTC%2FUSD&venue=coinbase', { signal });
    }
    if (!response.ok && (filters.has('mic') || filters.has('exchange'))) {
      response = await fetch('/api/price-history?' + new URLSearchParams({ symbol: market.symbol }), { signal });
    }
    const result = await response.json();
    if (!response.ok) throw new Error(result.error);
    if (!signal.aborted) show(result.bars, result.source);
  } catch (error) {
    if (!signal.aborted) {
      const message = error instanceof TypeError || error instanceof SyntaxError
        ? 'Daily prices could not be loaded.' : error.message;
      setStatus(message + ' You can import a CSV.');
    }
  }
}

upload.addEventListener('change', async () => {
  const file = upload.files[0];
  if (!file) return;
  const signal = begin('Imported daily prices', 'Reading ' + file.name + '…');
  try {
    if (file.size > 500_000) throw new Error('Choose a CSV under 500 KB.');
    const bars = readDailyCsv(await file.text());
    if (!signal.aborted) show(bars, file.name);
  } catch (error) {
    if (!signal.aborted) setStatus(error.message);
  }
});

document.querySelector('#oscillator-import').addEventListener('click', () => {
  upload.closest('details').open = true;
});
