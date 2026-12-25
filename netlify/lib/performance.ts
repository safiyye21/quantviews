import type { trades } from '../../db/schema.js';

type Trade = typeof trades.$inferSelect;

export function rounded(amount: number) {
  return Number(amount.toFixed(8));
}

export function tradeProfit(trade: Trade) {
  const difference = trade.side === 'long' ? trade.exit - trade.entry : trade.entry - trade.exit;
  return rounded(difference * trade.units - trade.fees);
}

export function performanceByCurrency(trades: Trade[]) {
  const groups = new Map<string, Trade[]>();
  for (const trade of trades) {
    const group = groups.get(trade.currency) ?? [];
    group.push(trade);
    groups.set(trade.currency, group);
  }
  return [...groups.entries()].map(([currency, group]) => {
    const daily = new Map<string, number>();
    let wins = 0;
    let worstTrade = 0;
    for (const trade of group) {
      const net = tradeProfit(trade);
      if (net > 0) wins += 1;
      worstTrade = Math.min(worstTrade, net);
      daily.set(trade.closedOn, rounded((daily.get(trade.closedOn) ?? 0) + net));
    }
    let pnl = 0;
    let peak = 0;
    let drawdown = 0;
    const dates = [...daily.keys()].sort();
    const points = [0];
    for (const day of dates) {
      pnl = rounded(pnl + (daily.get(day) ?? 0));
      peak = Math.max(peak, pnl);
      drawdown = Math.max(drawdown, rounded(peak - pnl));
      points.push(pnl);
    }
    return {
      currency, pnl, drawdown, worstTrade, points,
      count: group.length, winRate: (wins * 100 / group.length).toFixed(1),
      firstDate: dates[0], lastDate: dates[dates.length - 1],
    };
  });
}

export function portfolioSummaries(
  portfolios: { id: string; name: string; currency: string }[],
  holdings: { portfolioId: string; units: number; cost: number; mark: number; markedOn: string }[],
) {
  const rows = new Map(portfolios.map(portfolio => [portfolio.id, {
    id: portfolio.id, name: portfolio.name, currency: portfolio.currency,
    count: 0, cost: 0, value: 0, oldestMark: '',
  }]));
  for (const holding of holdings) {
    const row = rows.get(holding.portfolioId);
    if (!row) continue;
    row.count += 1;
    row.cost += holding.units * holding.cost;
    row.value += holding.units * holding.mark;
    if (!row.oldestMark || holding.markedOn < row.oldestMark) row.oldestMark = holding.markedOn;
  }
  return [...rows.values()].map(row => {
    const change = rounded(row.value - row.cost);
    return { ...row, change, returnPercent: row.cost > 0 ? 100 * change / row.cost : null };
  });
}
