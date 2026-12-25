const form = document.querySelector('#advanced-calculator');
const error = form.querySelector('.field-error');
const results = document.querySelectorAll('[data-result]');

const decimal = (value, digits = 8) => value.toLocaleString('en-GB', { maximumFractionDigits: digits });
const money = (value, currency) => new Intl.NumberFormat('en-GB', {
  style: 'currency', currency, currencyDisplay: 'code',
}).format(value);

function requireInput(condition, message) {
  if (!condition) throw new Error(message);
}

function positionSizing(data) {
  const { balance, risk, side, entry, stop, multiplier, conversion, step, fees, leverage, slippage, currency } = data;
  const distance = side === 'long' ? entry - stop : stop - entry;
  requireInput(entry > 0 && distance > 0, 'Set the stop below entry for a long, or above entry for a short.');
  requireInput(balance > 0 && risk > 0 && multiplier > 0 && conversion > 0 && step >= 0.00000001,
    'Enter positive balance, risk, units per contract and conversion values. The minimum contract increment is 0.00000001.');
  const budget = balance * (risk / 100);
  const perContract = (distance + slippage) * multiplier * conversion + fees;
  const stepRisk = perContract * step;
  const wholeSteps = Math.floor(budget / stepRisk);
  requireInput(Number.isSafeInteger(wholeSteps), 'The contract increment is too small for this risk budget.');
  const size = wholeSteps * step;
  const units = size * multiplier;
  const exposure = units * entry * conversion;
  return {
    size: decimal(size), units: decimal(units), budget: money(budget, currency),
    risk: money(wholeSteps * stepRisk, currency), exposure: money(exposure, currency), margin: money(exposure / leverage, currency),
  };
}

function riskReward({ side, entry, stop, target, units, fees, currency }) {
  const direction = side === 'long' ? 1 : -1;
  const riskDistance = (entry - stop) * direction;
  const rewardDistance = (target - entry) * direction;
  requireInput(entry > 0 && units > 0 && riskDistance > 0 && rewardDistance > 0,
    'Enter positive entry and units. A long needs a stop below entry and a target above it. A short needs the reverse.');
  const risk = riskDistance * units + fees;
  const reward = rewardDistance * units - fees;
  return {
    ratio: reward > 0 ? decimal(reward / risk, 2) + ' : 1' : 'No net upside',
    risk: money(risk, currency), reward: money(reward, currency),
    breakeven: reward > 0 ? decimal(100 * risk / (risk + reward), 2) + '%' : '—',
  };
}

function forexPip({ pair, currency, units, conversion, entry, exit }) {
  const quoteCurrency = pair.slice(3);
  requireInput(units > 0 && entry > 0 && exit > 0 && (currency === quoteCurrency || conversion > 0),
    'Enter positive units and prices, and a positive conversion rate when currencies differ.');
  const pipSize = quoteCurrency === 'JPY' ? 0.01 : 0.0001;
  const rate = currency === quoteCurrency ? 1 : conversion;
  const pipValue = pipSize * units;
  const move = (exit - entry) / pipSize;
  return {
    value: money(pipValue * rate, currency), quote: money(pipValue, quoteCurrency),
    move: decimal(move, 3) + ' pips', movementValue: money((exit - entry) * units * rate, currency),
  };
}

function compoundGrowth({ currency, principal, contribution, rate, years, frequency, timing }) {
  requireInput(principal > 0 || contribution > 0, 'Enter a starting amount or a regular contribution.');
  const periodRate = rate / 100 / frequency;
  const periods = years * frequency;
  let value = principal;
  for (let period = 0; period < periods; period += 1) {
    if (timing === 'start') value += contribution;
    value *= 1 + periodRate;
    if (timing === 'end') value += contribution;
  }
  const contributed = principal + contribution * periods;
  const realised = Math.expm1(frequency * Math.log1p(periodRate)) * 100;
  return {
    value: money(value, currency), contributed: money(contributed, currency),
    growth: money(value - contributed, currency), realised: decimal(realised, 3) + '%',
  };
}

const calculations = {
  'position-sizing-pro': positionSizing,
  'risk-reward-calculator': riskReward,
  'forex-pip-calculator': forexPip,
  'compound-growth-calculator': compoundGrowth,
};

function calculate() {
  error.hidden = true;
  const data = Object.fromEntries(new FormData(form));
  for (const input of form.querySelectorAll('input[type=number]')) data[input.name] = input.valueAsNumber;
  if ('frequency' in data) data.frequency = Number(data.frequency);
  try {
    const output = calculations[form.dataset.calculator](data);
    requireInput(!Object.values(output).some(value => /∞|NaN/.test(value)), 'These values are too large to calculate.');
    for (const row of results) row.textContent = output[row.dataset.result];
  } catch (problem) {
    for (const row of results) row.textContent = '—';
    error.textContent = problem.message;
    error.hidden = false;
  }
}

function syncForexRate() {
  const conversion = form.elements.conversion;
  if (conversion && form.dataset.calculator === 'forex-pip-calculator') {
    conversion.disabled = form.elements.pair.value.endsWith(form.elements.currency.value);
  }
}

form.addEventListener('change', syncForexRate);
form.addEventListener('submit', (event) => {
  event.preventDefault();
  calculate();
});
syncForexRate();
calculate();
