import { readDailyCsv } from './indicators.js?v=3';
import { analyse, backtest } from './engine.js?v=1';
import { hideOscillators, showOscillators } from './oscillator-charts.js?v=1';

const status = document.querySelector('#analytics-status');
const title = document.querySelector('#analytics-instrument');
const metrics = document.querySelector('#indicator-metrics');
const research = document.querySelector('#research-sections');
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
  research.hidden = true;
  upload.closest('details').hidden = false;
  hideOscillators();
  title.textContent = label;
  setStatus(message);
  return pending.signal;
}

function show(bars, source, currency, market) {
  const analysis = analyse(bars);
  const { oscillators } = analysis;
  const values = {
    rsi: analysis.rsi,
    macd: analysis.macd,
    signal: analysis.signal,
    histogram: analysis.histogram,
    stochastic: oscillators.stochastic.at(-1),
    stochasticSignal: oscillators.stochasticSignal.at(-1),
    sma20: analysis.sma[20],
    sma50: analysis.sma[50],
    sma100: analysis.sma[100],
    sma200: analysis.sma[200],
    ema9: analysis.ema[9],
    ema20: analysis.ema[20],
    ema50: analysis.ema[50],
    ema100: analysis.ema[100],
    ema200: analysis.ema[200],
    bbUpper: analysis.bollinger?.upper,
    bbMiddle: analysis.bollinger?.middle,
    bbLower: analysis.bollinger?.lower,
    adx: analysis.adx,
    atr: analysis.atr,
    stochRsiK: analysis.stochRsiK,
    stochRsiD: analysis.stochRsiD,
    relativeVolume: analysis.relativeVolume,
    momentum: analysis.momentum,
    dailyVolatility: analysis.dailyVolatility,
    drawdown: analysis.drawdown,
  };
  for (const value of metrics.querySelectorAll('[data-indicator]')) {
    const indicator = value.dataset.indicator;
    const amount = values[indicator];
    value.textContent = Number.isFinite(amount)
      ? number.format(amount) + (value.hasAttribute('data-percent') ? '%' : value.hasAttribute('data-multiplier') ? '×' : '')
      : '—';
  }
  status.textContent = source + (currency ? ' · ' + currency : '') + ' · Daily end-of-day bars · '
    + bars.length + ' observations · Latest ' + bars.at(-1).date
    + (bars.length < 50 ? ' · Some lookbacks need more history.' : '');
  const visibleBars = bars.slice(-90);
  oscillatorStatus.textContent = title.textContent + ' · ' + source + ' · Last ' + visibleBars.length + ' daily bars';
  showOscillators(visibleBars, oscillators, oscillatorNumber);
  showResearch(bars, analysis, source, market);
  metrics.hidden = false;
}

function showResearch(bars, analysis, source, market = {}) {
  const instrument = market.name || market.label || market.symbol || title.textContent;
  const kind = market.kind || 'listed';
  const close = bars.at(-1).close;
  const ema50 = analysis.ema[50];
  const ema200 = analysis.ema[200];
  const trend = Number.isFinite(ema50) && Number.isFinite(ema200)
    ? close > ema50 && ema50 > ema200 ? 1 : close < ema50 && ema50 < ema200 ? -1 : 0
    : null;
  const trendText = trend === 1 ? 'Price is above EMA 50, which is above EMA 200.'
    : trend === -1 ? 'Price is below EMA 50, which is below EMA 200.'
      : trend === 0 ? 'Price and EMA 50 / EMA 200 do not form a fully aligned trend.'
        : 'Trend alignment is unavailable until at least 200 daily observations are available.';
  const rsiText = analysis.rsi === null ? 'RSI 14 is unavailable.'
    : analysis.rsi >= 70 ? `RSI 14 is elevated at ${number.format(analysis.rsi)}.`
      : analysis.rsi <= 30 ? `RSI 14 is low at ${number.format(analysis.rsi)}.`
        : `RSI 14 is between the conventional 30 and 70 reference levels at ${number.format(analysis.rsi)}.`;
  const macdText = analysis.histogram === null ? 'MACD histogram is unavailable.'
    : `MACD histogram is ${analysis.histogram >= 0 ? 'positive' : 'negative'} at ${number.format(analysis.histogram)}.`;
  const adxText = analysis.adx === null ? 'ADX 14 is unavailable.'
    : `ADX 14 is ${number.format(analysis.adx)}; readings above 25 are often used to describe stronger trend conditions, not direction.`;
  document.querySelector('#technical-research').textContent = [
    `${instrument} · ${bars.length} daily bars from ${bars[0].date} to ${bars.at(-1).date} (${source}).`,
    trendText, rsiText, macdText, adxText,
    `Combined momentum score: ${Number.isFinite(analysis.momentum) ? number.format(analysis.momentum) : 'unavailable'} on a −100 to +100 scale (equal-weight normalized RSI, Stochastic RSI and ATR-scaled MACD components). These are descriptive indicators, not trade instructions.`,
  ].join(' ');

  const averages = analysis.smaSeries[50];
  const test = bars.length >= 50
    ? backtest(bars, index => averages[index] !== null && bars[index].close > averages[index])
    : null;
  document.querySelector('#backtest-research').textContent = test
    ? `Illustrative historical rule test: hold when daily close is above SMA 50; execute at the next daily close; assume 0.1% cost per side. Over ${bars[0].date}–${bars.at(-1).date}: ${number.format(test.returnPct)}% vs ${number.format(test.buyAndHoldPct)}% buy-and-hold, ${test.trades} entries, ${number.format(test.maxDrawdownPct)}% strategy drawdown. Historical sample only; not predictive.`
    : 'The SMA 50 reference rule needs at least 50 daily bars. No strategy result is inferred from shorter history.';

  document.querySelector('#fundamentals-research').textContent = kind === 'listed'
    ? 'No dedicated fundamentals feed is connected. Revenue, earnings, valuation and analyst estimates are omitted rather than inferred.'
    : 'Company revenue and earnings are not applicable to this instrument. No asset-specific fundamentals dataset is connected.';

  document.querySelector('#market-research').textContent =
    'No instrument-specific live news or events feed is connected. The link below opens an external news search; its results are not QuantView-verified reporting.';
  const newsLink = document.querySelector('#research-news-link');
  newsLink.href = 'https://news.google.com/search?' + new URLSearchParams({ q: instrument });
  document.querySelector('#research-funding-link').hidden = true;
  document.querySelector('#research-company-link').hidden = true;

  const risk = [];
  if (Number.isFinite(analysis.dailyVolatility)) {
    risk.push(`20-session realized daily volatility is ${number.format(analysis.dailyVolatility)}% (not annualized).`);
  }
  if (Number.isFinite(analysis.atr) && close > 0) {
    risk.push(`ATR 14 is ${number.format(analysis.atr)}, or ${number.format(100 * analysis.atr / close)}% of the latest close.`);
  }
  if (Number.isFinite(analysis.drawdown)) {
    risk.push(`Maximum close-to-close drawdown in this loaded sample is ${number.format(analysis.drawdown)}%.`);
  }
  risk.push(analysis.relativeVolume === null
    ? 'Relative volume is unavailable because this history does not contain a complete 20-bar volume baseline.'
    : `Latest volume is ${number.format(analysis.relativeVolume)}× its prior 20-bar average.`);
  risk.push('This is historical price risk only; it excludes portfolio exposure, liquidity, gaps and future events.');
  document.querySelector('#risk-research').textContent = risk.join(' ');

  const momentumDirection = Number.isFinite(analysis.momentum)
    ? analysis.momentum > 10 ? 1 : analysis.momentum < -10 ? -1 : 0
    : null;
  const conclusion = trend !== null && momentumDirection !== null && trend !== 0 && momentumDirection !== 0
    ? trend === momentumDirection
      ? 'The measured trend alignment and combined momentum currently point in the same direction.'
      : 'The measured trend alignment and combined momentum conflict.'
    : 'The available technical measures are mixed or insufficient for a directional conclusion.';
  document.querySelector('#conclusion-research').textContent = `${conclusion} ${trendText} ${rsiText} ${macdText} Fundamentals and instrument-specific news are not connected, so this is an incomplete evidence set—not an investment recommendation.`;
  research.hidden = false;
}

export function showCompanyIntelligence(company) {
  pending?.abort();
  pending = undefined;
  metrics.hidden = true;
  upload.closest('details').open = false;
  upload.closest('details').hidden = true;
  hideOscillators();
  title.textContent = company.name;
  status.textContent = 'Private-company profile · public market prices are not applicable.';
  oscillatorStatus.textContent = company.name + ' · no listed price series available';
  document.querySelector('#technical-research').textContent =
    'No listed daily price history is available for this private company. Technical indicators and price-based backtests are not applicable.';
  document.querySelector('#backtest-research').textContent = 'No buy/sell signal or backtest is generated without a verified price series.';
  document.querySelector('#fundamentals-research').textContent =
    'No primary-source financial dataset is connected here. Reported figures and estimates are not supplied or mixed together.';
  document.querySelector('#market-research').textContent =
    'Use the external research links below to review current company information; QuantView has not verified or summarized those search results.';
  document.querySelector('#risk-research').textContent =
    'No market price history or portfolio exposure data is available, so volatility and downside cannot be quantified. Private-company shares may be illiquid.';
  document.querySelector('#conclusion-research').textContent =
    'There is not enough verified financial, market or event data here for an evidence-based company conclusion. Missing data is not evidence of positive or negative performance.';
  document.querySelector('#research-news-link').href =
    'https://news.google.com/search?' + new URLSearchParams({ q: company.name });
  document.querySelector('#research-funding-link').href =
    'https://www.crunchbase.com/textsearch?' + new URLSearchParams({ q: company.name });
  document.querySelector('#research-company-link').href = company.website;
  document.querySelector('#research-funding-link').hidden = false;
  document.querySelector('#research-company-link').hidden = false;
  research.hidden = false;
}

function showUnavailableResearch(market, error) {
  const instrument = market.name || market.label || market.symbol || 'This instrument';
  document.querySelector('#technical-research').textContent =
    `${instrument}: historical prices could not be loaded (${error}). Indicators and a backtest are not generated without verified price history.`;
  document.querySelector('#backtest-research').textContent =
    'No strategy performance is reported because no usable historical bars were returned.';
  document.querySelector('#fundamentals-research').textContent = market.kind === 'listed'
    ? 'No dedicated fundamentals feed is connected. Revenue, earnings, valuation and estimates are not inferred.'
    : 'Fundamental data for this asset class is not connected; no substitute values are estimated.';
  document.querySelector('#market-research').textContent =
    'No instrument-specific live news or events feed is connected. The link below opens an external search, not QuantView-verified reporting.';
  document.querySelector('#research-news-link').href =
    'https://news.google.com/search?' + new URLSearchParams({ q: instrument });
  document.querySelector('#research-funding-link').hidden = true;
  document.querySelector('#research-company-link').hidden = true;
  document.querySelector('#risk-research').textContent =
    'Price volatility, drawdown and volume risk cannot be calculated until valid history is available. No portfolio exposure data is connected.';
  document.querySelector('#conclusion-research').textContent =
    'There is insufficient verified data for a technical conclusion or signal. Provider failure or missing data is not evidence of positive or negative performance.';
  research.hidden = false;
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
    kind: crypto ? 'crypto' : exchange === 'FX_IDC' ? 'forex' : exchange === 'OANDA' ? 'commodity' : 'listed',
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
    if (!signal.aborted) show(result.bars, result.source, result.currency, market);
  } catch (error) {
    if (!signal.aborted) {
      const message = error instanceof TypeError || error instanceof SyntaxError
        ? 'Daily prices could not be loaded.' : error.message;
      setStatus(message + ' You can import a CSV.');
      showUnavailableResearch(market, message);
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
    if (!signal.aborted) show(bars, file.name, '', { name: file.name, kind: 'listed' });
  } catch (error) {
    if (!signal.aborted) setStatus(error.message);
  }
});

document.querySelector('#oscillator-import').addEventListener('click', () => {
  upload.closest('details').open = true;
});
