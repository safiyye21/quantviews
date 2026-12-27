const form = document.querySelector('#symbol-search');
const input = document.querySelector('#ticker-input');
const status = document.querySelector('#search-status');
const results = document.querySelector('#search-results');
let pending;

function link(label, url) {
  const anchor = document.createElement('a');
  anchor.textContent = label;
  anchor.href = url;
  anchor.target = '_blank';
  anchor.rel = 'noopener noreferrer';
  return anchor;
}

function button(label, action) {
  const control = document.createElement('button');
  control.type = 'button';
  control.className = 'text-button';
  control.textContent = label;
  control.addEventListener('click', action);
  return control;
}

function group(title, rows) {
  const section = document.createElement('section');
  const heading = document.createElement('h3');
  heading.textContent = title;
  const list = document.createElement('ul');
  list.append(...rows);
  section.append(heading, list);
  return section;
}

function row(name, details, actions) {
  const item = document.createElement('li');
  const title = document.createElement('strong');
  title.textContent = name;
  const meta = document.createElement('small');
  meta.textContent = details.filter(Boolean).join(' · ');
  const operations = document.createElement('div');
  operations.className = 'result-actions';
  operations.append(...actions);
  item.append(title, meta, operations);
  return item;
}

export function setupSearch({ directSymbol, openChart, openAnalytics, openCompany }) {
  document.querySelector('#focus-search').addEventListener('click', () => input.focus());

  async function search(query) {
    pending?.abort();
    pending = new AbortController();
    const { signal } = pending;
    status.textContent = 'Searching for ' + query + '…';
    results.replaceChildren();
    results.hidden = true;
    document.querySelector('#companies-house').href = 'https://find-and-update.company-information.service.gov.uk/search/companies?q=' + encodeURIComponent(query);
    document.querySelector('#sec-filings').href = 'https://www.sec.gov/edgar/search/#' + new URLSearchParams({ q: query, forms: 'S-1,F-1' });

    const direct = directSymbol(query);
    const directLink = direct && group('Direct chart', [row(direct, ['TradingView symbol'], [
      button('Open chart', () => openChart(direct)),
    ])]);
    if (directLink) {
      results.append(directLink);
      results.hidden = false;
    }
    try {
      const response = await fetch('/api/instrument-search?' + new URLSearchParams({ q: query }), { signal });
      if (!response.ok) throw new Error('Search is temporarily unavailable.');
      const data = await response.json();
      if (signal.aborted) return;

      const cards = [];
      function listingRow(item) {
        const label = [item.symbol, item.exchange].filter(Boolean).join(' · ');
        const actions = [button('Analyse daily prices', () => openAnalytics({ ...item, label }, item.chart))];
        if (item.chart) actions.unshift(button('Open chart', () => openChart(item.chart, item)));
        return row(item.name, [label, item.type, item.country, item.currency, item.source], actions);
      }
      const listed = data.listings.filter(item => item.kind === 'listed');
      const crypto = data.listings.filter(item => item.kind === 'crypto');
      const markets = data.listings.filter(item => item.kind === 'commodity' || item.kind === 'forex');
      if (listed.length) cards.push(group('Market listings', listed.map(listingRow)));
      if (markets.length) cards.push(group('Commodities and forex', markets.map(listingRow)));
      if (crypto.length) cards.push(group('Crypto pairs', crypto.map(listingRow)));
      if (data.companies?.length) cards.push(group('Private companies', data.companies.map(company =>
        row(company.name, [company.type, 'Market prices and reported financials are not available in this directory'], [
          button('Open intelligence', () => openCompany(company)),
          link('Official website ↗', company.website),
          link('Funding research ↗', 'https://www.crunchbase.com/textsearch?q=' + encodeURIComponent(company.name)),
          link('News ↗', 'https://news.google.com/search?q=' + encodeURIComponent(company.name)),
        ]))));
      if (data.entities.length) cards.push(group('Legal entities · GLEIF', data.entities.map(entity =>
        row(entity.name, [entity.lei, entity.jurisdiction || entity.country, entity.status], [
          link('View registry record ↗', 'https://search.gleif.org/#/record/' + encodeURIComponent(entity.lei)),
        ]))));
      if (directLink && !data.listings.some(item => item.chart === direct)) cards.push(directLink);
      results.replaceChildren(...cards);
      results.hidden = cards.length === 0;

      const count = data.listings.length + (data.companies?.length ?? 0) + data.entities.length;
      const message = count ? count + (count === 1 ? ' result' : ' results') + ' for ' + query + '.'
        : 'No directory matches for ' + query + '.';
      status.textContent = data.unavailable.length ? message + ' Unavailable source: ' + data.unavailable.join(', ') + '.' : message;
    } catch (error) {
      if (!signal.aborted) status.textContent = 'Search is temporarily unavailable. Try again or use the research links below.';
    }
  }

  form.addEventListener('submit', event => {
    event.preventDefault();
    const query = input.value.trim();
    if (!query) {
      input.setCustomValidity('Enter a company name, ticker or LEI.');
      input.reportValidity();
      return;
    }
    search(query);
    document.querySelector('#intelligence').scrollIntoView({ block: 'nearest' });
  });
  input.addEventListener('input', () => input.setCustomValidity(''));

  const query = new URLSearchParams(location.search).get('symbol');
  if (query && !directSymbol(query) && query.length <= 100) {
    input.value = query;
    search(query);
  }
}
