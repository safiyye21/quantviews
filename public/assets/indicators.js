// Bars must be in chronological order. An indicator stays unavailable until its lookback is filled.
export function sma(values, period) {
  return values.map((_, index) => {
    if (index < period - 1) return null;
    const window = values.slice(index - period + 1, index + 1);
    return window.includes(null) ? null : window.reduce((sum, value) => sum + value, 0) / period;
  });
}

export function ema(values, period) {
  const initial = sma(values, period);
  let previous = null;
  return values.map((value, index) => {
    if (value === null) return null;
    previous = previous === null ? initial[index] : previous + (value - previous) * (2 / (period + 1));
    return previous;
  });
}

function relativeStrength(closes, period) {
  let gain = 0;
  let loss = 0;
  return closes.map((value, index) => {
    if (index === 0) return null;
    const change = value - closes[index - 1];
    const up = Math.max(0, change);
    const down = Math.max(0, -change);
    if (index <= period) {
      gain += up / period;
      loss += down / period;
    } else {
      gain = (gain * (period - 1) + up) / period;
      loss = (loss * (period - 1) + down) / period;
    }
    if (index < period) return null;
    if (loss === 0) return gain === 0 ? 50 : 100;
    return 100 - 100 / (1 + gain / loss);
  });
}

export function indicators(bars) {
  const closes = bars.map(bar => bar.close);
  const fast = ema(closes, 12);
  const slow = ema(closes, 26);
  const macd = slow.map((value, index) => value === null ? null : fast[index] - value);
  const signal = ema(macd, 9);
  const histogram = macd.map((value, index) => signal[index] === null ? null : value - signal[index]);
  const stochastic = bars.map((bar, index) => {
    if (index < 13) return null;
    const window = bars.slice(index - 13, index + 1);
    const high = Math.max(...window.map(row => row.high));
    const low = Math.min(...window.map(row => row.low));
    return high === low ? null : 100 * (bar.close - low) / (high - low);
  });

  const recentCloses = closes.slice(-21);
  const changes = recentCloses.slice(1).map((value, index) => Math.log(value / recentCloses[index]));
  const mean = changes.reduce((sum, change) => sum + change, 0) / changes.length;
  const dailyVolatility = changes.length < 20 ? null
    : 100 * Math.sqrt(changes.reduce((sum, change) => sum + (change - mean) ** 2, 0) / (changes.length - 1));
  let peak = closes[0];
  let drawdown = 0;
  for (const close of closes) {
    peak = Math.max(peak, close);
    drawdown = Math.max(drawdown, 100 * (1 - close / peak));
  }

  return {
    oscillators: { rsi: relativeStrength(closes, 14), macd, signal, histogram, stochastic, stochasticSignal: sma(stochastic, 3) },
    sma20: sma(closes, 20).at(-1),
    sma50: sma(closes, 50).at(-1),
    dailyVolatility,
    drawdown: closes.length < 2 ? null : drawdown,
  };
}

export function readDailyCsv(input) {
  const [header, ...rows] = input.trim().split(/\r?\n/).filter(row => row.trim());
  const columns = (header ?? '').split(',').map(name => name.trim().replace(/^"|"$/g, '').toLowerCase());
  const indexes = ['date', 'high', 'low', 'close'].map(name => columns.indexOf(name));
  const volumeIndex = columns.indexOf('volume');
  if (indexes.some(index => index === -1) || rows.length < 2 || rows.length > 2000) {
    throw new Error('Use a CSV with date, high, low and close columns and 2 to 2,000 daily rows.');
  }

  const dateSet = new Set();
  const prices = rows.map((row, index) => {
    const fields = row.split(',').map(value => value.trim().replace(/^"|"$/g, ''));
    const [date, highText, lowText, closeText] = indexes.map(column => fields[column]);
    const high = Number(highText);
    const low = Number(lowText);
    const close = Number(closeText);
    const volume = volumeIndex < 0 ? undefined : Number(fields[volumeIndex]);
    const time = Date.parse(date);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(time)
      || new Date(time).toISOString().slice(0, 10) !== date || dateSet.has(date)
      || [high, low, close].some(price => !Number.isFinite(price) || price < 1e-12 || price > 1e15)
      || (volumeIndex >= 0 && (!Number.isFinite(volume) || volume < 0))
      || low > close || close > high) {
      throw new Error('Check row ' + (index + 2) + '. Use unique YYYY-MM-DD dates and positive prices with low ≤ close ≤ high.');
    }
    dateSet.add(date);
    return { date, high, low, close, ...(volumeIndex >= 0 ? { volume } : {}) };
  });
  return prices.sort((a, b) => a.date.localeCompare(b.date));
}
