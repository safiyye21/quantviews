const charts = document.querySelector('#oscillator-plots');
const panels = Array.from(charts.querySelectorAll('[data-oscillator]'), figure => ({
  canvas: figure.querySelector('canvas'),
  readings: Array.from(figure.querySelectorAll('[data-reading]')),
  empty: figure.querySelector('p'),
  reference: { rsi: [30, 70], stochastic: [20, 80] }[figure.dataset.oscillator],
}));
const tickFormat = new Intl.NumberFormat('en-GB', { maximumSignificantDigits: 3, notation: 'compact' });
const plots = new Map();

function draw(canvas) {
  const plot = plots.get(canvas);
  const width = canvas.clientWidth;
  const height = canvas.clientHeight;
  if (!plot || !width || !height) return;

  const ratio = window.devicePixelRatio || 1;
  canvas.width = Math.round(width * ratio);
  canvas.height = Math.round(height * ratio);
  const context = canvas.getContext('2d');
  if (!context) return;
  context.scale(ratio, ratio);

  const { series, reference } = plot;
  const style = getComputedStyle(canvas);
  const colour = name => style.getPropertyValue('--' + name).trim();
  const limit = reference ? 100 : (Math.max(...series.flat().map(value => Math.abs(value))) || 1) * 1.1;
  const floor = reference ? 0 : -limit;
  const ticks = reference ?? [-limit / 2, 0, limit / 2];
  const left = 5;
  const right = width - 58;
  const top = 8;
  const bottom = height - 8;
  const step = (right - left) / Math.max(1, series[0].length - 1);
  const x = index => left + index * step;
  const y = value => bottom - (value - floor) / (limit - floor) * (bottom - top);

  context.font = `11px ${style.fontFamily}`;
  context.textBaseline = 'middle';
  for (const tick of ticks) {
    context.strokeStyle = colour('line');
    context.setLineDash(tick === 0 ? [] : [3, 3]);
    context.beginPath();
    context.moveTo(left, y(tick));
    context.lineTo(right, y(tick));
    context.stroke();
    context.fillStyle = colour('muted');
    const label = tick !== 0 && Math.abs(tick) < 0.001 ? tick.toExponential(1) : tickFormat.format(tick);
    context.fillText(label, right + 7, y(tick));
  }

  const [primary, signal, histogram] = series;
  const barWidth = Math.max(1, Math.min(8, step * 0.65));
  const positive = colour('green');
  const negative = colour('red');
  if (histogram) {
    context.globalAlpha = 0.55;
    histogram.forEach((value, index) => {
      if (!Number.isFinite(value)) return;
      context.fillStyle = value >= 0 ? positive : negative;
      context.fillRect(x(index) - barWidth / 2, y(0), barWidth, y(value) - y(0));
    });
    context.globalAlpha = 1;
  }

  function line(values, stroke, dash) {
    context.beginPath();
    context.strokeStyle = stroke;
    context.lineWidth = 1.5;
    context.setLineDash(dash);
    let hasPrevious = false;
    let last = -1;
    values.forEach((value, index) => {
      if (!Number.isFinite(value)) {
        hasPrevious = false;
        return;
      }
      if (hasPrevious) context.lineTo(x(index), y(value));
      else context.moveTo(x(index), y(value));
      hasPrevious = true;
      last = index;
    });
    context.stroke();
    if (last >= 0) {
      context.beginPath();
      context.fillStyle = stroke;
      context.arc(x(last), y(values[last]), 2.5, 0, Math.PI * 2);
      context.fill();
    }
  }

  if (signal) line(signal, colour('text'), [5, 3]);
  line(primary, colour('blue'), []);
}

const observer = new ResizeObserver(entries => {
  for (const { target } of entries) draw(target);
});
for (const { canvas } of panels) observer.observe(canvas);

export function hideOscillators() {
  charts.hidden = true;
}

export function showOscillators(bars, oscillators, format) {
  charts.hidden = false;
  for (const { canvas, readings, empty, reference } of panels) {
    const series = readings.map(reading => {
      const values = oscillators[reading.dataset.reading].slice(-bars.length);
      const latest = values.at(-1);
      reading.textContent = Number.isFinite(latest) ? format.format(latest) : '—';
      return values;
    });
    const available = series.some(values => values.some(Number.isFinite));
    canvas.hidden = !available;
    empty.hidden = available;
    plots.set(canvas, { series, reference });
    draw(canvas);
  }
  const dates = [bars[0].date, bars.at(-1).date];
  charts.querySelectorAll('time').forEach((time, index) => {
    time.dateTime = dates[index];
    time.textContent = dates[index];
  });
}
