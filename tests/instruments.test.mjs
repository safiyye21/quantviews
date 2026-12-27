import test from 'node:test';
import assert from 'node:assert/strict';
import { coreInstruments, instrumentKind } from '../netlify/lib/instruments.ts';

test('the example searches resolve to the right market classes', () => {
  const cases = [
    ['NVIDIA', 'listed', 'NVDA'],
    ['Anthropic', 'private', undefined],
    ['GOLD', 'commodity', 'XAU/USD'],
    ['Bitcoin', 'crypto', 'BTC/USD'],
    ['EUR/USD', 'forex', 'EUR/USD'],
  ];

  for (const [query, kind, symbol] of cases) {
    const { listings, companies } = coreInstruments(query);
    const result = listings[0] ?? companies[0];
    assert.ok(result, query + ' should match the directory');
    assert.equal('kind' in result ? result.kind : 'private', kind);
    assert.equal('symbol' in result ? result.symbol : undefined, symbol);
  }
});

test('private companies are not represented as tradable listings', () => {
  const result = coreInstruments('Anthropic');
  assert.equal(result.listings.length, 0);
  assert.equal(result.companies[0].website, 'https://www.anthropic.com/');
});

test('provider instrument types are grouped by asset class', () => {
  assert.equal(instrumentKind('Digital Currency'), 'crypto');
  assert.equal(instrumentKind('Forex'), 'forex');
  assert.equal(instrumentKind('Commodity'), 'commodity');
  assert.equal(instrumentKind('Common Stock'), 'listed');
});
