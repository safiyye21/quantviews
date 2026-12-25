(() => {
  'use strict';

  const byId = (id) => document.getElementById(id);
  const format = (value) => value.toLocaleString('en-GB', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });

  function showResult(tool, result, detail) {
    byId(tool + '-result').textContent = result;
    byId(tool + '-detail').textContent = detail;
  }

  byId('calculate-position')?.addEventListener('click', () => {
    const balance = byId('balance').valueAsNumber;
    const risk = byId('risk').valueAsNumber;
    const entry = byId('entry').valueAsNumber;
    const stop = byId('stop').valueAsNumber;
    if (![balance, risk, entry, stop].every(Number.isFinite) ||
        balance <= 0 || risk <= 0 || risk > 100 || entry <= 0 || stop < 0 || entry === stop) {
      showResult('position', '—', 'Enter a positive balance, risk percentage up to 100%, and different valid entry and stop prices.');
      return;
    }

    const riskBudget = balance * risk / 100;
    const priceRisk = Math.abs(entry - stop);
    showResult('position', format(riskBudget / priceRisk),
      `Risk budget: ${format(riskBudget)} · Price risk per unit: ${format(priceRisk)}. Fees and contract multipliers are excluded.`);
  });

  byId('calculate-margin')?.addEventListener('click', () => {
    const price = byId('margin-price').valueAsNumber;
    const units = byId('margin-units').valueAsNumber;
    const leverage = Number(byId('margin-leverage').value);
    if (![price, units, leverage].every(Number.isFinite) || price <= 0 || units <= 0 || leverage < 1) {
      showResult('margin', '—', 'Enter a positive price, units and leverage of at least 1×.');
      return;
    }

    const positionValue = price * units;
    showResult('margin', '$' + format(positionValue / leverage),
      `Position value: $${format(positionValue)} · Leverage: ${leverage}×. Contract multipliers and provider rules are excluded.`);
  });

  byId('calculate-rr')?.addEventListener('click', () => {
    const entry = byId('rr-entry').valueAsNumber;
    const stop = byId('rr-stop').valueAsNumber;
    const target = byId('rr-target').valueAsNumber;
    const isLong = byId('rr-direction').value === 'long';
    const risk = isLong ? entry - stop : stop - entry;
    const reward = isLong ? target - entry : entry - target;
    if (![entry, stop, target].every(Number.isFinite) || entry <= 0 || risk <= 0 || reward <= 0) {
      showResult('rr', '—', 'For a long, stop must be below entry and target above it. For a short, the reverse applies.');
      return;
    }

    showResult('rr', `${(reward / risk).toFixed(2)} : 1`,
      `Risk distance: ${format(risk)} · Reward distance: ${format(reward)}. This is a price-distance ratio, not a probability.`);
  });
})();
