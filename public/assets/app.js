(() => {
  'use strict';
  let positionType = 'LONG';
  let currentSymbol = 'OANDA:XAUUSD';
  const $ = (id) => document.getElementById(id);
  const money = (value) => '$' + value.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

  function renderChart(symbol) {
    const chart = $('tradingview_chart');
    chart.replaceChildren();
    if (!window.TradingView || typeof window.TradingView.widget !== 'function') {
      chart.textContent = 'The chart provider could not be loaded. Please check your connection and try again.';
      return;
    }
    const study = $('chart-study').value;
    new window.TradingView.widget({
      autosize: true, symbol, interval: 'D', timezone: 'Etc/UTC', theme: 'dark', style: '1',
      locale: 'en', toolbar_bg: '#151924', enable_publishing: false, allow_symbol_change: true,
      container_id: 'tradingview_chart', studies: study ? [study] : [],
    });
  }

  function renderTradingView(symbol) {
    currentSymbol = symbol;
    $('chart-title').textContent = `${symbol.split(':').pop()} · ${symbol}`;
    renderChart(symbol);
    const gauge = $('gauge_container');
    gauge.replaceChildren();
    const wrapper = document.createElement('div');
    wrapper.className = 'tradingview-widget-container';
    const inner = document.createElement('div');
    inner.className = 'tradingview-widget-container__widget';
    wrapper.append(inner);
    const script = document.createElement('script');
    script.src = 'https://s3.tradingview.com/external-embedding/embed-widget-technical-analysis.js';
    script.async = true;
    script.text = JSON.stringify({ interval: '1m', width: '100%', isTransparent: false, height: 390, symbol, showIntervalTabs: true, displayMode: 'single', locale: 'en', colorTheme: 'dark' });
    wrapper.append(script);
    gauge.append(wrapper);
  }

  function normaliseSymbol(value) {
    const input = value.trim().toUpperCase();
    if (!input) return null;
    if (input.includes(':')) return /^[A-Z0-9._-]+:[A-Z0-9._-]+$/.test(input) ? input : null;
    const aliases = { GOLD: 'OANDA:XAUUSD', XAU: 'OANDA:XAUUSD', XAUUSD: 'OANDA:XAUUSD', SILVER: 'OANDA:XAGUSD', XAG: 'OANDA:XAGUSD', BTC: 'BITSTAMP:BTCUSD', BITCOIN: 'BITSTAMP:BTCUSD', SPX: 'FOREXCOM:SPXUSD', SP500: 'FOREXCOM:SPXUSD', NASDAQ100: 'FOREXCOM:NSXUSD', EURUSD: 'FX_IDC:EURUSD' };
    if (aliases[input]) return aliases[input];
    if (/^[A-Z0-9._-]{1,20}$/.test(input)) return `NASDAQ:${input}`;
    return null;
  }

  function calculate() {
    const entry = $('calc-entry').valueAsNumber;
    const exit = $('calc-exit').valueAsNumber;
    const units = $('calc-size').valueAsNumber;
    const leverage = Number($('calc-leverage').value);
    const fees = Number($('calc-fees').value);
    const error = $('calc-error');
    const values = [entry, exit, units, leverage, fees];
    if (values.some((v) => !Number.isFinite(v)) || entry <= 0 || exit < 0 || units <= 0 || leverage < 1 || fees < 0) {
      error.hidden = false;
      error.textContent = 'Enter valid positive prices and units. Fees cannot be negative.';
      ['res-total', 'res-margin', 'res-profit', 'res-roi'].forEach((id) => $(id).textContent = '—');
      return;
    }
    error.hidden = true;
    const positionValue = entry * units;
    const grossPnl = (positionType === 'LONG' ? exit - entry : entry - exit) * units;
    const netPnl = grossPnl - fees;
    const margin = positionValue / leverage;
    const returnOnMargin = margin > 0 ? (netPnl / margin) * 100 : 0;
    $('res-total').textContent = money(positionValue);
    $('res-margin').textContent = money(margin);
    $('res-profit').textContent = `${netPnl >= 0 ? '+' : '−'}${money(Math.abs(netPnl))}`;
    $('res-roi').textContent = `${returnOnMargin >= 0 ? '+' : '−'}${Math.abs(returnOnMargin).toFixed(2)}%`;
    const colour = netPnl >= 0 ? 'var(--green)' : 'var(--red)';
    $('res-profit').style.color = colour;
    $('res-roi').style.color = colour;
  }

  document.addEventListener('DOMContentLoaded', () => {
    $('year').textContent = new Date().getFullYear();
    const tickerInput = $('ticker-input');
    tickerInput.addEventListener('input', () => tickerInput.setCustomValidity(''));
    $('symbol-search').addEventListener('submit', (event) => {
      event.preventDefault();
      const symbol = normaliseSymbol(tickerInput.value);
      if (!symbol) {
        tickerInput.setCustomValidity('Enter a valid symbol, such as GOLD or NASDAQ:NVDA.');
        tickerInput.reportValidity();
        return;
      }
      renderTradingView(symbol);
    });
    document.querySelectorAll('[data-symbol]').forEach((button) => button.addEventListener('click', () => renderTradingView(button.dataset.symbol)));
    $('chart-study').addEventListener('change', () => renderChart(currentSymbol));
    $('screener-market').addEventListener('change', (event) => {
      const source = $('screener-frame');
      const config = {
        width: '100%', height: 520, defaultColumn: 'overview', defaultScreen: 'general',
        market: event.currentTarget.value, showToolbar: true, colorTheme: 'dark', isTransparent: false, locale: 'en',
      };
      const widget = document.createElement('div');
      widget.className = 'tradingview-widget-container';
      const inner = document.createElement('div');
      inner.className = 'tradingview-widget-container__widget';
      const script = document.createElement('script');
      script.src = 'https://s3.tradingview.com/external-embedding/embed-widget-screener.js';
      script.async = true;
      script.text = JSON.stringify(config);
      widget.append(inner, script);
      source.replaceChildren(widget);
    });

    $('btn-long').addEventListener('click', () => setDirection('LONG'));
    $('btn-short').addEventListener('click', () => setDirection('SHORT'));
    ['calc-entry', 'calc-exit', 'calc-size', 'calc-leverage', 'calc-fees'].forEach((id) => $(id).addEventListener('input', calculate));
    $('calc-leverage').addEventListener('change', calculate);
    function setDirection(direction) {
      positionType = direction;
      $('btn-long').classList.toggle('selected', direction === 'LONG');
      $('btn-short').classList.toggle('selected', direction === 'SHORT');
      $('btn-long').classList.toggle('long', direction === 'LONG');
      $('btn-short').classList.toggle('short', direction === 'SHORT');
      $('btn-long').setAttribute('aria-pressed', String(direction === 'LONG'));
      $('btn-short').setAttribute('aria-pressed', String(direction === 'SHORT'));
      calculate();
    }
    calculate();
    const requested = new URLSearchParams(location.search).get('symbol');
    renderTradingView((requested && normaliseSymbol(requested)) || currentSymbol);
  });
})();
