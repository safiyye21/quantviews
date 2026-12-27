import { indicators, sma, ema } from './indicators.js?v=3';

function wilder(values, period) {
  let seed = 0;
  let count = 0;
  let previous = null;
  return values.map(value => {
    if (value === null || !Number.isFinite(value)) {
      seed = 0;
      count = 0;
      previous = null;
      return null;
    }
    if (previous !== null) return previous = (previous * (period - 1) + value) / period;
    seed += value;
    count++;
    if (count === period) previous = seed / period;
    return previous;
  });
}

export function atrAdx(bars, period = 14) {
  const trueRange = [];
  const positiveMovement = [];
  const negativeMovement = [];

  bars.forEach((bar, index) => {
    const previous = bars[index - 1];
    if (!previous) {
      trueRange.push(null);
      positiveMovement.push(null);
      negativeMovement.push(null);
      return;
    }
    trueRange.push(Math.max(
      bar.high - bar.low,
      Math.abs(bar.high - previous.close),
      Math.abs(bar.low - previous.close),
    ));
    const up = bar.high - previous.high;
    const down = previous.low - bar.low;
    positiveMovement.push(up > down && up > 0 ? up : 0);
    negativeMovement.push(down > up && down > 0 ? down : 0);
  });

  const atr = wilder(trueRange, period);
  const plus = wilder(positiveMovement, period);
  const minus = wilder(negativeMovement, period);
  const dx = atr.map((range, index) => {
    if (range === null) return null;
    const total = plus[index] + minus[index];
    return total === 0 ? 0 : 100 * Math.abs(plus[index] - minus[index]) / total;
  });
  return { atr, adx: wilder(dx, period) };
}

export function bollinger(closes, period = 20, width = 2) {
  return sma(closes, period).map((middle, index) => {
    if (middle === null) return null;
    const window = closes.slice(index - period + 1, index + 1);
    const variance = window.reduce((sum, value) => sum + (value - middle) ** 2, 0) / period;
    const deviation = Math.sqrt(variance);
    return { upper: middle + width * deviation, middle, lower: middle - width * deviation };
  });
}

export function stochRsi(rsi, period = 14) {
  const raw = rsi.map((value, index) => {
    const window = rsi.slice(index - period + 1, index + 1);
    if (window.length < period || window.some(item => !Number.isFinite(item))) return null;
    const low = Math.min(...window);
    const high = Math.max(...window);
    return high === low ? null : 100 * (value - low) / (high - low);
  });
  const k = sma(raw, 3);
  return { k, d: sma(k, 3) };
}

export function relativeVolumeSeries(bars, period = 20) {
  return bars.map((_, index) => {
    const window = bars.slice(index - period, index + 1);
    if (window.length !== period + 1
      || window.some(bar => !Number.isFinite(bar.volume) || bar.volume < 0)) return null;
    const average = window.slice(0, -1).reduce((sum, bar) => sum + bar.volume, 0) / period;
    return average > 0 ? window.at(-1).volume / average : null;
  });
}

export function relativeVolume(bars, period = 20) {
  return relativeVolumeSeries(bars, period).at(-1) ?? null;
}

export function analyse(bars) {
  const closes = bars.map(bar => bar.close);
  const base = indicators(bars);
  const { oscillators } = base;
  const { atr, adx } = atrAdx(bars);
  const stoch = stochRsi(oscillators.rsi);
  const bands = bollinger(closes);
  const relativeVolumes = relativeVolumeSeries(bars);
  const emaPeriods = [9, 20, 50, 100, 200];
  const smaPeriods = [20, 50, 100, 200];
  const emaSeries = Object.fromEntries(emaPeriods.map(period => [period, ema(closes, period)]));
  const smaSeries = Object.fromEntries(smaPeriods.map(period => [period, sma(closes, period)]));
  const emaValues = Object.fromEntries(emaPeriods.map(period => [period, emaSeries[period].at(-1) ?? null]));
  const smaValues = Object.fromEntries(smaPeriods.map(period => [period, smaSeries[period].at(-1) ?? null]));
  const momentumSeries = closes.map((_, index) => {
    const rsi = oscillators.rsi[index];
    const stochRsiK = stoch.k[index];
    const histogram = oscillators.histogram[index];
    const range = atr[index];
    const macdScore = range > 0 && Number.isFinite(histogram)
      ? 100 * Math.tanh(histogram / range)
      : range === 0 && histogram === 0 ? 0 : null;
    return [rsi, stochRsiK, macdScore].every(Number.isFinite)
      ? ((rsi - 50) * 2 + (stochRsiK - 50) * 2 + macdScore) / 3 : null;
  });
  const rsi = oscillators.rsi.at(-1) ?? null;
  const stochRsiK = stoch.k.at(-1) ?? null;
  const histogram = oscillators.histogram.at(-1) ?? null;
  const latestAtr = atr.at(-1) ?? null;
  const momentum = momentumSeries.at(-1) ?? null;

  return {
    rsi,
    macd: oscillators.macd.at(-1) ?? null,
    signal: oscillators.signal.at(-1) ?? null,
    histogram,
    atr: latestAtr,
    adx: adx.at(-1) ?? null,
    stochRsiK,
    stochRsiD: stoch.d.at(-1) ?? null,
    bollinger: bands.at(-1) ?? null,
    relativeVolume: relativeVolumes.at(-1) ?? null,
    momentum: Number.isFinite(momentum) ? momentum : null,
    momentumSeries,
    relativeVolumeSeries: relativeVolumes,
    ema: emaValues,
    sma: smaValues,
    emaSeries,
    smaSeries,
    atrSeries: atr,
    adxSeries: adx,
    bollingerSeries: bands,
    stochasticRsiSeries: stoch,
    oscillators,
    dailyVolatility: base.dailyVolatility,
    drawdown: base.drawdown,
  };
}

export function backtest(bars, wantsLong, costPerSide = 0.001) {
  if (!Number.isFinite(costPerSide) || costPerSide < 0 || costPerSide >= 1) {
    throw new RangeError('Transaction cost must be between 0 and 1.');
  }
  if (bars.length < 2) return null;

  let equity = 1;
  let held = false;
  let entries = 0;
  let peak = 1;
  let maxDrawdown = 0;

  const recordDrawdown = () => {
    peak = Math.max(peak, equity);
    maxDrawdown = Math.max(maxDrawdown, 100 * (1 - equity / peak));
  };

  for (let index = 1; index < bars.length; index++) {
    if (held) equity *= bars[index].close / bars[index - 1].close;
    recordDrawdown();

    const next = Boolean(wantsLong(index - 1));
    if (next !== held) {
      equity *= 1 - costPerSide;
      held = next;
      if (next) entries++;
      recordDrawdown();
    }
  }
  if (held) {
    equity *= 1 - costPerSide;
    recordDrawdown();
  }

  const buyAndHold = bars.at(-1).close / bars[0].close * (1 - costPerSide) ** 2;
  return {
    returnPct: 100 * (equity - 1),
    buyAndHoldPct: 100 * (buyAndHold - 1),
    maxDrawdownPct: maxDrawdown,
    trades: entries,
  };
}
