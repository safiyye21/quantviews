import { setupSearch } from './intelligence.js?v=2';
import { analyticsMarket, loadAnalytics, showCompanyIntelligence } from './terminal-analytics.js?v=4';

(() => {
  'use strict';
  let positionType = 'LONG';
  let currentSymbol = 'OANDA:XAUUSD';
  const $ = (id) => document.getElementById(id);
  function money(value) {
    const currency = $('calc-currency').value;
    return value.toLocaleString(currency === 'USD' ? 'en-US' : 'en-GB', { style: 'currency', currency });
  }

  function renderChart(symbol) {
    const chart = $('tradingview_chart');
    chart.replaceChildren();
    if (!symbol) return;
    if (!window.TradingView || typeof window.TradingView.widget !== 'function') {
      const unavailable = document.createElement('p');
      unavailable.className = 'chart-unavailable';
      unavailable.textContent = 'The chart provider could not be loaded. Please check your connection and try again.';
      chart.append(unavailable);
      return;
    }
    const study = $('chart-study').value;
    new window.TradingView.widget({
      autosize: true, symbol, interval: 'D', timezone: 'Etc/UTC', theme: 'dark', style: '1',
      locale: 'en', toolbar_bg: '#151924', enable_publishing: false, allow_symbol_change: true,
      container_id: 'tradingview_chart', studies: study ? [study] : [],
    });
  }

  function renderStrengthGauge(symbol) {
    const gauge = $('gauge_container');
    const config = {
      symbol, interval: '1m', width: '100%', height: 390, showIntervalTabs: true,
      displayMode: 'single', locale: 'en', colorTheme: 'dark', isTransparent: false,
    };
    mountTradingViewEmbed(gauge, 'technical-analysis', config);
  }

  function mountTradingViewEmbed(container, name, config) {
    const widget = document.createElement('div');
    widget.className = 'tradingview-widget-container';
    const inner = document.createElement('div');
    inner.className = 'tradingview-widget-container__widget';
    const script = document.createElement('script');
    script.src = `https://s3.tradingview.com/external-embedding/embed-widget-${name}.js`;
    script.async = true;
    script.text = JSON.stringify(config);
    script.addEventListener('error', () => {
      const unavailable = document.createElement('p');
      unavailable.className = 'chart-unavailable';
      unavailable.textContent = 'The TradingView widget could not be loaded.';
      widget.replaceWith(unavailable);
    });
    widget.append(inner, script);
    container.replaceChildren(widget);
  }

  function selectChart(symbol) {
    currentSymbol = symbol;
    $('chart-title').textContent = `${symbol.split(':').pop()} · ${symbol}`;
    renderChart(symbol);
    renderStrengthGauge(symbol);
  }

  function openMarket(symbol, listing, target) {
    if (symbol) selectChart(symbol);
    loadAnalytics(listing ? { ...listing, label: listing.label ?? listing.symbol + ' · ' + listing.exchange } : analyticsMarket(symbol));
    if (target) {
      target.focus({ preventScroll: true });
      target.scrollIntoView({ block: 'start' });
    }
  }

  function directSymbol(value) {
    const input = value.trim().toUpperCase();
    if (/^[A-Z0-9._-]{1,16}:[A-Z0-9._-]{1,24}$/.test(input)) return input;
    const aliases = { GOLD: 'OANDA:XAUUSD', XAU: 'OANDA:XAUUSD', XAUUSD: 'OANDA:XAUUSD', SILVER: 'OANDA:XAGUSD', XAG: 'OANDA:XAGUSD', BTC: 'COINBASE:BTCUSD', BITCOIN: 'COINBASE:BTCUSD', SPX: 'FOREXCOM:SPXUSD', SP500: 'FOREXCOM:SPXUSD', NASDAQ100: 'FOREXCOM:NSXUSD', EURUSD: 'FX_IDC:EURUSD' };
    return Object.hasOwn(aliases, input) ? aliases[input] : null;
  }

  function calculate() {
    const entry = $('calc-entry').valueAsNumber;
    const exit = $('calc-exit').valueAsNumber;
    const units = $('calc-size').valueAsNumber;
    const instrument = $('calc-instrument').value;
    const futures = instrument === 'futures';
    const leverage = Number($('calc-leverage').value);
    const multiplier = instrument === 'spot' ? 1 : $('calc-multiplier').valueAsNumber;
    const fees = Number($('calc-fees').value);
    const error = $('calc-error');
    const positionValue = entry * units * multiplier;
    const margin = futures ? $('calc-contract-margin').valueAsNumber * units : positionValue / leverage;
    const grossPnl = (positionType === 'LONG' ? exit - entry : entry - exit) * units * multiplier;
    const netPnl = grossPnl - fees;
    const returnOnMargin = (netPnl / margin) * 100;
    const values = [entry, exit, units, fees, multiplier, positionValue, margin, netPnl, returnOnMargin];
    if (values.some(v => !Number.isFinite(v)) || entry <= 0 || (exit < 0 && !futures)
      || units <= 0 || (futures && !Number.isInteger(units)) || multiplier <= 0 || fees < 0 || margin <= 0) {
      error.hidden = false;
      error.textContent = futures
        ? 'Enter a positive entry price, whole contracts, contract multiplier and margin. Fees cannot be negative.'
        : 'Enter valid prices, position size and units per lot where applicable. Fees cannot be negative.';
      ['res-total', 'res-margin', 'res-profit', 'res-roi'].forEach((id) => $(id).textContent = '—');
      return;
    }
    error.hidden = true;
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
    setupSearch({
      directSymbol,
      openChart: (symbol, listing) => openMarket(symbol, listing, $('chart-title')),
      openAnalytics: (listing, symbol) => openMarket(symbol, listing, $('analytics-title')),
      openCompany: company => {
        currentSymbol = '';
        $('chart-title').textContent = company.name + ' · Private company';
        const chartMessage = document.createElement('p');
        chartMessage.className = 'chart-unavailable';
        chartMessage.textContent = 'No public market price chart is available for this private company.';
        $('tradingview_chart').replaceChildren(chartMessage);
        const gaugeMessage = document.createElement('p');
        gaugeMessage.className = 'chart-unavailable';
        gaugeMessage.textContent = 'A market technical summary is not applicable without a listed price series.';
        $('gauge_container').replaceChildren(gaugeMessage);
        showCompanyIntelligence(company);
        $('analytics-title').focus({ preventScroll: true });
        $('analytics-title').scrollIntoView({ block: 'start' });
      },
    });
    document.querySelectorAll('[data-symbol]').forEach(button => button.addEventListener('click', () => openMarket(button.dataset.symbol)));
    $('chart-study').addEventListener('change', () => renderChart(currentSymbol));
    $('screener-market').addEventListener('change', (event) => {
      const source = $('screener-frame');
      const config = {
        width: '100%', height: 520, defaultColumn: 'overview', defaultScreen: 'general',
        market: event.currentTarget.value, showToolbar: true, colorTheme: 'dark', isTransparent: false, locale: 'en',
      };
      mountTradingViewEmbed(source, 'screener', config);
    });

    $('btn-long').addEventListener('click', () => setDirection('LONG'));
    $('btn-short').addEventListener('click', () => setDirection('SHORT'));
    ['calc-entry', 'calc-exit', 'calc-size', 'calc-multiplier', 'calc-contract-margin', 'calc-fees'].forEach(id => $(id).addEventListener('input', calculate));
    $('calc-currency').addEventListener('change', calculate);
    $('calc-instrument').addEventListener('change', () => {
      const instrument = $('calc-instrument').value;
      const futures = instrument === 'futures';
      $('calc-size-label').textContent = futures ? 'Contracts' : instrument === 'forex' ? 'Lots' : 'Units / shares';
      $('calc-size').step = futures ? '1' : 'any';
      $('calc-exit').min = futures ? '' : '0';
      $('calc-multiplier-field').hidden = instrument === 'spot';
      $('calc-multiplier-label').textContent = futures ? 'Value per price point' : 'Units per lot';
      $('calc-multiplier').value = instrument === 'forex' ? '100000' : '';
      $('calc-leverage-field').hidden = futures;
      $('calc-contract-margin-field').hidden = !futures;
      calculate();
    });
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
    openMarket((requested && directSymbol(requested)) || currentSymbol);
  });
})();
