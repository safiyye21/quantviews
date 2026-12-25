import { api, notify } from './pro-api.js?v=1';

const buttons = [...document.querySelectorAll('[data-billing]')];
const membershipStatus = document.querySelector('#membership-status');
const watchlistView = document.querySelector('#watchlist-list');
const addList = document.querySelector('#watchlist-form');
let membership;
let loadRevision = 0;
let reloadWorkspace;
let live = false;

function create(tag, text, className) {
  const node = document.createElement(tag);
  if (text) node.textContent = text;
  if (className) node.className = className;
  return node;
}

function action(label, handler) {
  const button = create('button', label, 'text-button');
  button.type = 'button';
  button.addEventListener('click', handler);
  return button;
}

export function showPremium(state, reload) {
  membership = state;
  reloadWorkspace = reload;
  const status = membership.cancelScheduled ? 'Cancellation scheduled. Premium access continues through the paid period.'
    : membership.active ? 'Premium Elite is active.'
      : membership.canManage ? 'Stripe has a subscription for this account. Manage billing to check its status.'
        : membership.available ? 'No active subscription.' : 'Stripe checkout is unavailable in this environment.';
  membershipStatus.textContent = status;
  for (const button of buttons) {
    const name = button.dataset.billing;
    button.hidden = !membership.available || (name === 'checkout' ? membership.canManage
      : name === 'portal' ? !membership.canManage
        : name === 'cancel' ? !membership.active || membership.cancelScheduled
          : !membership.active || !membership.cancelScheduled);
  }
  document.querySelectorAll('[data-locked]').forEach(node => { node.hidden = membership.active; });
  document.querySelectorAll('[data-premium-content]').forEach(node => { node.hidden = !membership.active; });
}

export function resetPremium() {
  membership = undefined;
  live = false;
  loadRevision += 1;
  watchlistView.replaceChildren();
  document.querySelector('#risk-summary').replaceChildren();
  document.querySelector('#trade-review-output').hidden = true;
}

for (const button of buttons) {
  button.addEventListener('click', async () => {
    const name = button.dataset.billing;
    if (name === 'cancel' && !window.confirm('Cancel renewal at the end of this billing period?')) return;
    for (const other of buttons) other.disabled = true;
    try {
      const result = await api('billing', 'POST', { action: name });
      if (result.url) {
        window.location.assign(result.url);
        return;
      }
      await reloadWorkspace();
      notify(name === 'cancel' ? 'Cancellation scheduled.' : 'Subscription renewal restored.');
    } catch (error) {
      notify(error.message, true);
    } finally {
      for (const other of buttons) other.disabled = false;
    }
  });
}

async function updateWatchlists(payload, button) {
  button.disabled = true;
  try {
    await api('watchlists', 'POST', payload);
    if (!live) return;
    if (payload.action === 'create') addList.reset();
    await renderWatchlists();
    notify('Watchlists updated.');
  } catch (error) {
    if (live) notify(error.message, true);
  } finally {
    button.disabled = false;
  }
}

function listRecord(list, markets) {
  const article = create('article', '', 'watchlist-record');
  const title = create('h4', list.name);
  const removeList = action('Delete watchlist', (event) => {
    if (window.confirm('Delete this watchlist and its symbols?')) {
      updateWatchlists({ action: 'delete', id: list.id }, event.currentTarget);
    }
  });
  const symbols = create('ul', '', 'watchlist-symbols');
  for (const { symbol } of markets) {
    const row = create('li');
    const href = create('a', symbol);
    href.href = '/?symbol=' + encodeURIComponent(symbol);
    row.append(href, action('Remove', event => updateWatchlists({ action: 'remove', id: list.id, symbol }, event.currentTarget)));
    symbols.append(row);
  }
  const form = create('form');
  const grid = create('div', '', 'form-grid');
  const label = create('label', 'Exchange and symbol', 'wide-field');
  const input = create('input');
  input.name = 'symbol';
  input.required = true;
  input.maxLength = 40;
  input.placeholder = 'e.g. NASDAQ:AAPL';
  const submit = create('button', 'Add symbol', 'secondary-button');
  label.append(input);
  grid.append(label);
  submit.classList.add('form-actions');
  form.append(grid, submit);
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    updateWatchlists({ action: 'add', id: list.id, symbol: input.value }, submit);
  });
  article.append(title, symbols, form, removeList);
  return article;
}

export async function renderWatchlists() {
  if (!membership?.active) {
    live = false;
    loadRevision += 1;
    return;
  }
  live = true;
  const current = ++loadRevision;
  try {
    const { lists, symbols } = await api('watchlists');
    if (current !== loadRevision) return;
    const groups = new Map(lists.map(list => [list.id, []]));
    for (const market of symbols) groups.get(market.watchlistId)?.push(market);
    watchlistView.replaceChildren(...(lists.length ? lists.map(list => listRecord(list, groups.get(list.id)))
      : [create('p', 'Create a watchlist to save market symbols.', 'workspace-empty')]));
  } catch (error) {
    if (current === loadRevision) watchlistView.replaceChildren(create('p', error.message, 'workspace-empty'));
  }
}

addList.addEventListener('submit', (event) => {
  event.preventDefault();
  updateWatchlists({ action: 'create', name: addList.elements.name.value }, event.submitter);
});

export function reviewAction(trade) {
  return action('AI review', async (event) => {
    const panel = document.querySelector('#trade-review-output');
    const output = document.querySelector('#trade-review-text');
    const button = event.currentTarget;
    const current = loadRevision;
    button.disabled = true;
    panel.hidden = false;
    output.textContent = 'Reviewing closed trade…';
    try {
      const result = await api('trade-review', 'POST', { id: trade.id });
      if (current === loadRevision) output.textContent = result.review;
    } catch (error) {
      if (current === loadRevision) output.textContent = error.message;
    } finally {
      button.disabled = false;
    }
  });
}
