import test from 'node:test';
import assert from 'node:assert/strict';
import { analyse, atrAdx, backtest, bollinger, relativeVolume, relativeVolumeSeries, stochRsi } from '../public/assets/engine.js';
import { readDailyCsv } from '../public/assets/indicators.js';

const rising = Array.from({ length: 260 }, (_, index) => ({
  high: index + 11,
  low: index + 9,
  close: index + 10,
  volume: 100,
}));

test('Wilder RSI, ATR and ADX converge correctly on a steady uptrend', () => {
  const result = analyse(rising);
  assert.equal(result.rsi, 100);
  assert.equal(result.atr, 2);
  assert.equal(result.adx, 100);
  assert.ok(Math.abs(result.macd - 7) < 0.01);
  assert.ok(Math.abs(result.signal - 7) < 0.01);
  assert.ok(Math.abs(result.histogram) < 0.01);
  assert.equal(result.ema[9], 265);
  assert.equal(result.ema[20], 259.5);
  assert.equal(result.ema[50], 244.5);
  assert.equal(result.ema[100], 219.5);
  assert.equal(result.ema[200], 169.5);
  assert.equal(result.sma[20], 259.5);
  assert.equal(result.sma[50], 244.5);
  assert.equal(result.sma[100], 219.5);
  assert.equal(result.sma[200], 169.5);
});

test('combined oscillator score remains bounded and flat MACD is zero', () => {
  const varying = Array.from({ length: 260 }, (_, index) => {
    const close = 100 + index * 0.2 + Math.sin(index * 0.7) * 2;
    return { high: close + 1, low: close - 1, close, volume: 50 + index };
  });
  const result = analyse(varying);
  assert.ok(Number.isFinite(result.momentum));
  assert.ok(result.momentum >= -100 && result.momentum <= 100);
  const flat = analyse(Array.from({ length: 60 }, () => ({ high: 5, low: 5, close: 5 })));
  assert.equal(flat.macd, 0);
  assert.equal(flat.signal, 0);
  assert.equal(flat.histogram, 0);
  assert.equal(flat.rsi, 50);
  assert.equal(flat.atr, 0);
});

test('short history leaves longer lookbacks unavailable', () => {
  const result = analyse(rising.slice(0, 10));
  assert.equal(result.rsi, null);
  assert.equal(result.adx, null);
  assert.equal(result.ema[200], null);
  assert.equal(result.bollinger, null);
  assert.equal(result.momentum, null);
});

test('Bollinger bands use the population standard deviation of the window', () => {
  const result = bollinger(Array.from({ length: 20 }, (_, index) => index + 1)).at(-1);
  assert.equal(result.middle, 10.5);
  assert.ok(Math.abs(result.upper - 22.032562594670797) < 1e-10);
  assert.ok(Math.abs(result.lower - -1.032562594670797) < 1e-10);
  assert.deepEqual(bollinger(Array(20).fill(5)).at(-1), { upper: 5, middle: 5, lower: 5 });
});

test('Stochastic RSI is bounded and flat RSI ranges remain undefined', () => {
  const values = [10, 20, 15, 30, 5, 25, 12, 40, 18, 35, 8, 32, 14, 45, 9, 28, 16, 38, 7, 33];
  const result = stochRsi(values, 5);
  assert.ok(result.k.filter(Number.isFinite).every(value => value >= 0 && value <= 100));
  assert.equal(stochRsi(Array(20).fill(50), 5).k.at(-1), null);
});

test('relative volume compares the current bar with the previous 20 bars', () => {
  const bars = [...rising.slice(0, 20), { ...rising[20], volume: 200 }];
  assert.equal(relativeVolume(bars), 2);
  assert.equal(relativeVolumeSeries(bars)[19], null);
  assert.equal(relativeVolumeSeries(bars)[20], 2);
  assert.equal(relativeVolume(rising.map(({ volume, ...bar }) => bar)), null);
});

test('flat prices produce zero ADX', () => {
  const result = atrAdx(Array.from({ length: 40 }, () => ({ high: 2, low: 1, close: 1.5 })));
  assert.equal(result.adx.at(-1), 0);
});

test('backtest enters at the next close, charges costs and compares buy-and-hold', () => {
  const bars = [10, 100, 200].map(close => ({ close }));
  const result = backtest(bars, index => index === 0, 0.01);
  assert.ok(Math.abs(result.returnPct - 96.02) < 1e-10);
  assert.ok(result.buyAndHoldPct > result.returnPct);
  assert.equal(result.trades, 1);
});

test('CSV import accepts optional volume and rejects invalid volume', () => {
  const header = 'date,high,low,close,volume';
  const valid = readDailyCsv(`${header}\n2025-01-01,12,9,10,100\n2025-01-02,13,10,11,120`);
  assert.equal(valid[1].volume, 120);
  const withoutVolume = readDailyCsv('date,high,low,close\n2025-01-01,12,9,10\n2025-01-02,13,10,11');
  assert.equal(withoutVolume[1].volume, undefined);
  assert.throws(
    () => readDailyCsv(`${header}\n2025-01-01,12,9,10,-1\n2025-01-02,13,10,11,120`),
    /Check row 2/,
  );
});
