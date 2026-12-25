import { api, notify } from './pro-api.js?v=1';

const form = document.querySelector('#alert-form');
const list = document.querySelector('#alerts-list');
const count = document.querySelector('#alert-count');
const availability = document.querySelector('#alert-availability');
const formatter = new Intl.NumberFormat('en-GB', { maximumFractionDigits: 8 });
const dates = new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeStyle: 'short' });
let enabled = false;
let ready = false;
let changing = false;
let revision = 0;

function create(tag, text, className) {
  const node = document.createElement(tag);
  if (text) node.textContent = text;
  if (className) node.className = className;
  return node;
}

function action(label, payload) {
  const button = create('button', label, 'text-button');
  button.type = 'button';
  button.addEventListener('click', () => change(payload, button));
  return button;
}

function alertCard(record) {
  const card = create('article', '', 'alert-card');
  const market = record.symbol + (record.mic ? ' · ' + record.mic : '');
  const contact = record.direction === 'above' ? 'at or above ' : 'at or below ';
  const currency = ' ' + record.quoteCurrency;
  const state = record.triggeredAt
    ? 'Triggered ' + dates.format(new Date(record.triggeredAt))
    : 'Watching';
  const details = create('p', state + ' · Latest checked price ' + formatter.format(record.lastPrice) + currency
    + ' · ' + dates.format(new Date(record.lastCheckedAt)), record.triggeredAt && !record.seenAt ? 'profit-positive' : 'fine-print');
  const buttons = create('div', '', 'record-actions');
  if (record.triggeredAt && !record.seenAt) buttons.append(action('Mark as read', { action: 'seen', id: record.id }));
  buttons.append(action('Delete alert', { action: 'delete', id: record.id }));
  card.append(create('h4', market), create('p', contact + formatter.format(record.target) + currency), details, buttons);
  return card;
}

export async function renderAlerts(active) {
  enabled = Boolean(active);
  const current = ++revision;
  if (!enabled) {
    count.hidden = true;
    return;
  }
  try {
    const { available, scheduled, records } = await api('price-alerts');
    if (current !== revision) return;
    const unread = records.filter(record => record.triggeredAt && !record.seenAt).length;
    count.textContent = String(unread);
    count.setAttribute('aria-label', unread + ' unread price alerts');
    count.hidden = !unread;
    ready = available;
    form.querySelector('button[type=submit]').disabled = changing || !ready;
    availability.textContent = !available ? 'Twelve Data is unavailable in this environment.'
      : scheduled ? 'Open alerts are checked in batches every five minutes. Individual markets may be checked less often.'
        : 'Preview checks the quote when you save an alert. Repeated checks run on the published site.';
    list.replaceChildren(...(records.length ? records.map(alertCard)
      : [create('p', 'Your saved alerts appear here.', 'workspace-empty')]));
  } catch (error) {
    if (current === revision) list.replaceChildren(create('p', error.message, 'workspace-empty'));
  }
}

export function resetAlerts() {
  enabled = false;
  ready = false;
  revision += 1;
  count.hidden = true;
  list.replaceChildren();
  form.reset();
}

async function change(payload, button) {
  if (changing || !enabled) return;
  changing = true;
  button.disabled = true;
  try {
    await api('price-alerts', 'POST', payload);
    if (!enabled) return;
    if (payload.action === 'create') {
      form.reset();
      notify('Price alert saved.');
    }
    await renderAlerts(true);
  } catch (error) {
    if (enabled) notify(error.message, true);
  } finally {
    changing = false;
    button.disabled = payload.action === 'create' && !ready;
  }
}

form.addEventListener('submit', (event) => {
  event.preventDefault();
  change({
    action: 'create', symbol: form.elements.symbol.value, mic: form.elements.mic.value,
    target: form.elements.target.valueAsNumber, direction: form.elements.direction.value,
  }, event.submitter);
});

setInterval(() => {
  if (enabled && location.hash === '#alerts' && document.visibilityState === 'visible') renderAlerts(true);
}, 60000);
