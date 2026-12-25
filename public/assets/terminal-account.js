const status = document.querySelector('#personal-status');
const holdings = document.querySelector('#terminal-holdings');
const watchlists = document.querySelector('#terminal-watchlists');
const dateFormat = new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeZone: 'UTC' });

function element(tag, text, className) {
  const node = document.createElement(tag);
  node.textContent = text;
  if (className) node.className = className;
  return node;
}

function money(amount, currency) {
  return amount.toLocaleString('en-GB', { style: 'currency', currency, currencyDisplay: 'code' });
}

async function get(path) {
  const response = await fetch('/api/' + path, { cache: 'no-store' });
  if (!response.ok) return { status: response.status };
  return { status: response.status, data: await response.json() };
}

function showHoldings(valuations) {
  for (const item of valuations) {
    const row = document.createElement('article');
    row.append(element('strong', item.name));
    if (item.count) {
      const amount = money(item.value, item.currency);
      const change = money(item.change, item.currency);
      const percent = item.returnPercent === null ? '' : ' (' + item.returnPercent.toFixed(2) + '%)';
      row.append(element('div', amount + ' marked value · ' + change + percent + ' unrealised P&L'),
        element('small', 'Oldest price ' + dateFormat.format(new Date(item.oldestMark)), 'record-detail'));
    } else {
      row.append(element('p', 'Add a holding in your workspace to track returns.', 'fine-print'));
    }
    holdings.append(row);
  }
}

function watchlistLink(symbol) {
  const link = element('a', symbol);
  link.href = '/?' + new URLSearchParams({ symbol });
  return link;
}

async function loadWatchlists() {
  const result = await get('watchlists');
  watchlists.append(element('h3', 'Saved watchlists'));
  if (!result.data) {
    watchlists.append(element('p', 'Your watchlists are temporarily unavailable.', 'fine-print'));
    return;
  }
  if (!result.data.lists.length) {
    watchlists.append(element('p', 'Saved watchlists appear here.', 'fine-print'));
    return;
  }
  const byList = Map.groupBy(result.data.symbols, item => item.watchlistId);
  const list = document.createElement('ul');
  for (const item of result.data.lists) {
    const row = document.createElement('li');
    const actions = element('div', '', 'result-actions');
    const symbols = (byList.get(item.id) ?? []).map(({ symbol }) => watchlistLink(symbol));
    actions.append(...(symbols.length ? symbols : [element('small', 'No symbols saved.', 'fine-print')]));
    row.append(element('strong', item.name), actions);
    list.append(row);
  }
  watchlists.append(list);
}

async function load() {
  try {
    let result = await get('workspace?view=terminal');
    if (result.status === 401) {
      const account = await get('account');
      if (account.data?.refreshed || account.data?.user) result = await get('workspace?view=terminal');
    }
    if (result.status === 401) {
      status.textContent = 'Sign in to see your saved holdings and watchlists.';
    } else if (!result.data || !result.data.membership.available) {
      status.textContent = 'Your portfolio and watchlists are temporarily unavailable.';
    } else if (!result.data.membership.active) {
      status.textContent = 'Saved portfolios and watchlists are included with Premium Elite.';
    } else {
      showHoldings(result.data.valuations);
      status.textContent = result.data.valuations.length ? 'Based on the prices you last saved.' : 'Create a portfolio to track your holdings here.';
      await loadWatchlists();
    }
  } catch {
    if (holdings.childElementCount) {
      watchlists.textContent = 'Your watchlists are temporarily unavailable.';
    } else {
      status.textContent = 'Your portfolio and watchlists are temporarily unavailable.';
    }
  }
}

load();
