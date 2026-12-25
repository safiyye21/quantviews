import { api, notify } from './pro-api.js?v=1';
import { renderAlerts, resetAlerts } from './pro-alerts.js?v=1';
import { renderWatchlists, resetPremium, reviewAction, showPremium } from './pro-premium.js?v=1';

const workspace = document.querySelector('#pro-workspace');
const sectionLinks = [...workspace.querySelectorAll('.pro-sections a')];
const forms = {
  trades: document.querySelector('#trade-form'),
  portfolios: document.querySelector('#portfolio-form'),
  holdings: document.querySelector('#holding-form'),
};
const labels = {
  trades: ['Add closed trade', 'Edit closed trade', 'Trade'],
  portfolios: ['Create portfolio', 'Rename portfolio', 'Portfolio'],
  holdings: ['Add holding', 'Edit holding', 'Holding'],
};
const currencies = ['USD', 'GBP', 'EUR', 'JPY', 'CHF', 'CAD', 'AUD', 'NZD'];
const formatters = new Map(currencies.map(currency => [currency, new Intl.NumberFormat('en-GB', {
  style: 'currency', currency, currencyDisplay: 'code',
})]));
const money = (amount, currency) => formatters.get(currency).format(amount === 0 ? 0 : amount);
const round = (amount) => Number(amount.toFixed(8));
const profit = (row) => round((row.side === 'long' ? row.exit - row.entry : row.entry - row.exit) * row.units - row.fees);
const tone = (value) => value < 0 ? 'profit-negative' : value > 0 ? 'profit-positive' : '';
const formatDate = new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeZone: 'UTC' });

let data;
let generation = 0;
let pendingMutation = false;

function element(tag, value, className) {
  const item = document.createElement(tag);
  if (value != null) item.textContent = value;
  if (className) item.className = className;
  return item;
}

function option(value, label = value) {
  const item = element('option', label);
  item.value = value;
  return item;
}

for (const select of document.querySelectorAll('[data-currency]')) {
  select.append(...currencies.map(currency => option(currency)));
}

function chooseSection() {
  const active = sectionLinks.find(link => link.hash === location.hash)?.hash ?? '#journal';
  for (const link of sectionLinks) {
    const selected = link.hash === active;
    if (selected) link.setAttribute('aria-current', 'location');
    else link.removeAttribute('aria-current');
    document.querySelector(link.hash).hidden = !selected;
  }
  if (active === '#alerts' && data?.membership.active) renderAlerts(true);
}

for (const link of sectionLinks) {
  link.addEventListener('click', (event) => {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    if (location.hash !== link.hash) history.pushState(null, '', link.hash);
    chooseSection();
  });
}
window.addEventListener('hashchange', chooseSection);
workspace.querySelectorAll('[data-locked] a').forEach(link => link.addEventListener('click', (event) => {
  event.preventDefault();
  history.pushState(null, '', link.hash);
  chooseSection();
  document.querySelector('#membership-heading').scrollIntoView({ block: 'nearest' });
}));

function today() {
  const now = new Date();
  const localTime = new Date(now.getTime() - now.getTimezoneOffset() * 60000);
  return localTime.toISOString().slice(0, 10);
}

function setForm(resource, record) {
  const form = forms[resource];
  form.reset();
  delete form.dataset.record;
  for (const name of ['closedOn', 'markedOn']) {
    if (form.elements[name]) form.elements[name].value = today();
  }
  if (resource === 'portfolios') form.elements.currency.disabled = Boolean(record);
  if (resource === 'holdings') form.elements.portfolioId.disabled = Boolean(record);
  if (record) {
    form.dataset.record = record.id;
    for (const [key, value] of Object.entries(record)) {
      if (form.elements[key]) form.elements[key].value = value;
    }
    form.querySelector('input')?.focus();
  }
  form.previousElementSibling.textContent = labels[resource][record ? 1 : 0];
  form.querySelector('.cancel-edit').hidden = !record;
}

function recordActions(resource, record) {
  const actions = element('div', '', 'record-actions');
  const edit = element('button', resource === 'portfolios' ? 'Rename' : 'Edit', 'text-button');
  const remove = element('button', 'Delete', 'text-button');
  edit.type = remove.type = 'button';
  const name = record.symbol ?? record.name;
  edit.setAttribute('aria-label', edit.textContent + ' ' + name);
  remove.setAttribute('aria-label', 'Delete ' + name);
  edit.addEventListener('click', () => setForm(resource, record));
  remove.addEventListener('click', () => {
    if (!pendingMutation && window.confirm(resource === 'portfolios' ? 'Delete this portfolio and its holdings?' : 'Delete this record?')) {
      mutate(resource, 'DELETE', record.id, undefined, remove);
    }
  });
  actions.append(edit, remove);
  return actions;
}

function table(headers, rows) {
  const wrap = element('div', '', 'table-wrap');
  const grid = element('table');
  const heading = grid.createTHead().insertRow();
  for (const label of headers) {
    const th = element('th', label);
    th.scope = 'col';
    heading.append(th);
  }
  const body = grid.createTBody();
  for (const cells of rows) {
    const row = body.insertRow();
    for (const cell of cells) row.insertCell().append(cell);
  }
  wrap.append(grid);
  return wrap;
}

function renderTrades() {
  const container = document.querySelector('#trade-history');
  if (!data.trades.length) {
    container.replaceChildren(element('p', 'Closed trades you save appear here.', 'workspace-empty'));
    return;
  }
  const rows = data.trades.map(row => {
    const trade = element('div', row.symbol);
    trade.append(element('span', [row.side, row.units + ' units'].join(' · '), 'record-detail'));
    if (row.notes) trade.append(element('span', row.notes, 'record-notes'));
    const net = profit(row);
    const actions = recordActions('trades', row);
    if (data.membership.active) actions.append(reviewAction(row));
    return [trade, formatDate.format(new Date(row.closedOn)), element('span', money(net, row.currency), tone(net)), actions];
  });
  container.replaceChildren(table(['Trade', 'Closed', 'Net P&L', 'Actions'], rows));
}

function renderPortfolios() {
  const container = document.querySelector('#portfolio-list');
  const selector = forms.holdings.elements.portfolioId;
  const previous = selector.value;
  selector.replaceChildren(...data.portfolios.map(record => option(record.id, record.name + ' · ' + record.currency)));
  if (data.portfolios.some(record => record.id === previous)) selector.value = previous;
  document.querySelector('#holding-panel').hidden = data.portfolios.length === 0;
  if (!data.portfolios.length) {
    container.replaceChildren(element('p', 'Create a portfolio to start tracking holdings.', 'workspace-empty'));
    return;
  }

  const valuations = new Map(data.valuations.map(item => [item.id, item]));
  const grouped = new Map(data.portfolios.map(portfolio => [portfolio.id, []]));
  for (const record of data.holdings) grouped.get(record.portfolioId)?.push(record);

  const sections = data.portfolios.map(portfolio => {
    const section = element('article', '', 'portfolio-record');
    const title = element('h4', portfolio.name);
    const records = grouped.get(portfolio.id);
    section.append(title, recordActions('portfolios', portfolio));
    if (!records.length) {
      section.append(element('p', 'Add a holding to value this portfolio.', 'workspace-empty'));
      return section;
    }
    const { currency } = portfolio;
    const valuation = valuations.get(portfolio.id);
    const totals = element('p', money(valuation.value, currency) + ' value · ', 'portfolio-totals');
    totals.append(element('span', money(valuation.change, currency) + ' unrealised P&L', tone(valuation.change)));
    if (valuation.returnPercent !== null) {
      totals.append(element('span', ' (' + valuation.returnPercent.toFixed(2) + '%)', tone(valuation.change)));
    }
    const basis = element('p', 'Cost basis ' + money(valuation.cost, currency)
      + ' · Oldest price ' + formatDate.format(new Date(valuation.oldestMark)), 'fine-print');
    const rows = records.map(record => {
      const holding = element('div', record.symbol);
      holding.append(element('span', record.units + ' units', 'record-detail'));
      const mark = element('div', money(record.mark, currency));
      mark.append(element('span', formatDate.format(new Date(record.markedOn)), 'record-detail'));
      const net = round((record.mark - record.cost) * record.units);
      return [holding, mark, element('span', money(net, currency), tone(net)), recordActions('holdings', record)];
    });
    section.append(totals, basis, table(['Holding', 'Price entered', 'Unrealised P&L', 'Actions'], rows));
    return section;
  });
  container.replaceChildren(...sections);
}

function equityChart(points, currency) {
  const canvas = element('canvas', '', 'performance-chart');
  canvas.width = 624;
  canvas.height = 140;
  canvas.setAttribute('role', 'img');
  canvas.setAttribute('aria-label', 'Cumulative net P&L from zero to ' + money(points[points.length - 1], currency) + ', plotted by trading day.');
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;
  let low = 0;
  let high = 0;
  for (const point of points) {
    low = Math.min(low, point);
    high = Math.max(high, point);
  }
  const pad = 8;
  const span = high - low;
  const y = (point) => span ? canvas.height - pad - ((point - low) / span) * (canvas.height - pad * 2) : canvas.height / 2;
  ctx.strokeStyle = '#63758e';
  ctx.setLineDash([5, 5]);
  ctx.beginPath();
  ctx.moveTo(pad, y(0));
  ctx.lineTo(canvas.width - pad, y(0));
  ctx.stroke();
  ctx.strokeStyle = '#76e7bc';
  ctx.lineWidth = 3;
  ctx.setLineDash([]);
  ctx.beginPath();
  points.forEach((point, index) => {
    const x = pad + (canvas.width - pad * 2) * index / (points.length - 1);
    if (index === 0) ctx.moveTo(x, y(point));
    else ctx.lineTo(x, y(point));
  });
  ctx.stroke();
  return canvas;
}

function renderPerformance() {
  const container = document.querySelector('#performance-metrics');
  if (!data.performance.length) {
    container.replaceChildren(element('p', 'Save a closed trade to see your realised P&L, win rate and drawdown.', 'workspace-empty'));
    return;
  }
  container.replaceChildren(...data.performance.map(({ currency, pnl, points, drawdown, count, winRate, firstDate, lastDate }) => {
    const card = element('article', '', 'panel workspace-card');
    const metrics = element('dl', '', 'calculator-metrics');
    const rows = [
      ['Realised net P&L', money(pnl, currency)],
      ['Closed trades', String(count)],
      ['Win rate', winRate + '%'],
      ['Maximum daily drawdown', money(drawdown, currency)],
    ];
    for (const [label, value] of rows) {
      const row = element('div');
      row.append(element('dt', label), element('dd', value));
      metrics.append(row);
    }
    const caption = element('div', '', 'chart-caption');
    caption.append(element('span', formatDate.format(new Date(firstDate))),
      element('span', formatDate.format(new Date(lastDate))));
    card.append(element('h3', currency + ' closed trades'), metrics, equityChart(points, currency), caption);
    return card;
  }));
}

function renderRisk() {
  const summary = document.querySelector('#risk-summary');
  const cards = data.performance.map(({ currency, drawdown, worstTrade }) => {
    const card = element('article', '', 'panel workspace-card');
    card.append(element('h3', currency + ' realised risk'),
      element('p', 'Maximum daily drawdown · ' + money(drawdown, currency)),
      element('p', 'Largest realised trade loss · ' + money(Math.abs(worstTrade), currency)));
    return card;
  });
  for (const portfolio of data.portfolios) {
    const values = new Map();
    for (const holding of data.holdings) {
      if (holding.portfolioId !== portfolio.id) continue;
      values.set(holding.symbol, (values.get(holding.symbol) ?? 0) + holding.units * holding.mark);
    }
    const ranked = [...values].sort((a, b) => b[1] - a[1]);
    const value = ranked.reduce((sum, item) => sum + item[1], 0);
    const card = element('article', '', 'panel workspace-card');
    card.append(element('h3', portfolio.name));
    if (value > 0) {
      const [symbol, position] = ranked[0];
      card.append(element('p', symbol + ' is ' + (position * 100 / value).toFixed(1) + '% of the marked portfolio.'));
      card.append(element('p', 'Market value entered · ' + money(value, portfolio.currency), 'fine-print'));
    } else {
      card.append(element('p', 'Enter prices for your holdings to see their concentration.', 'workspace-empty'));
    }
    cards.push(card);
  }
  summary.replaceChildren(...(cards.length ? cards
    : [element('p', 'Add a closed trade or portfolio to review risk.', 'workspace-empty')]));
}

export async function loadWorkspace() {
  const current = ++generation;
  const result = await api('workspace');
  if (current !== generation) return;
  data = result;
  showPremium(data.membership, loadWorkspace);
  renderTrades();
  renderPortfolios();
  renderPerformance();
  renderRisk();
  chooseSection();
  renderWatchlists();
  if (location.hash !== '#alerts') renderAlerts(data.membership.active);
}

export function clearWorkspace() {
  generation += 1;
  data = undefined;
  resetPremium();
  resetAlerts();
  for (const name of Object.keys(forms)) setForm(name);
  document.querySelector('#trade-history').replaceChildren();
  document.querySelector('#portfolio-list').replaceChildren();
  document.querySelector('#performance-metrics').replaceChildren();
  forms.holdings.elements.portfolioId.replaceChildren();
}

async function mutate(resource, method, id, payload, button) {
  if (pendingMutation) return;
  pendingMutation = true;
  button.disabled = true;
  const current = generation;
  const path = 'workspace/' + resource + (id ? '/' + id : '');
  let saved = false;
  try {
    try {
      await api(path, method, payload);
    } catch (error) {
      if (error.status !== 401) throw error;
      const account = await api('account');
      if (!account.user && !account.refreshed) throw error;
      if (current !== generation) return;
      await api(path, method, payload);
    }
    if (current !== generation) return;
    saved = true;
    setForm(resource);
    await loadWorkspace();
    if (data) notify(labels[resource][2] + (method === 'DELETE' ? ' deleted.' : ' saved.'));
  } catch (error) {
    if (error.status === 401) workspace.dispatchEvent(new Event('session-expired'));
    else if (data) notify(saved ? 'The change was saved. Refresh to update your workspace.' : error.message, true);
  } finally {
    button.disabled = false;
    pendingMutation = false;
  }
}

for (const [resource, form] of Object.entries(forms)) {
  setForm(resource);
  form.querySelector('.cancel-edit').addEventListener('click', () => setForm(resource));
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const payload = Object.fromEntries(new FormData(form));
    for (const input of form.querySelectorAll('input[type=number]')) payload[input.name] = input.valueAsNumber;
    const id = form.dataset.record;
    mutate(resource, id ? 'PATCH' : 'POST', id, payload, event.submitter);
  });
}
