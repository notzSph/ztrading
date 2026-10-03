export type JournalStatsTrade = {
  account: string;
  market?: string | null;
  ticker: string;
  netPnl: number;
};

export type JournalStat = {
  dimension: "Instrument" | "Account" | "Market";
  label: string;
  count: number;
  netPnl: number;
  wins: number;
  winRate: number;
  averagePnl: number;
};

function summarize(
  trades: JournalStatsTrade[],
  dimension: JournalStat["dimension"],
  label: string,
  predicate: (trade: JournalStatsTrade) => boolean,
): JournalStat {
  const matches = trades.filter(predicate);
  const netPnl = matches.reduce((total, trade) => total + (Number.isFinite(trade.netPnl) ? trade.netPnl : 0), 0);
  const wins = matches.filter((trade) => Number.isFinite(trade.netPnl) && trade.netPnl > 0).length;
  return {
    dimension,
    label,
    count: matches.length,
    netPnl,
    wins,
    winRate: matches.length ? (wins / matches.length) * 100 : 0,
    averagePnl: matches.length ? netPnl / matches.length : 0,
  };
}

export function buildJournalStats(trades: JournalStatsTrade[], selected: JournalStatsTrade): JournalStat[] {
  const market = selected.market?.trim() || "Unspecified market";
  return [
    summarize(trades, "Instrument", selected.ticker, (trade) => trade.ticker === selected.ticker),
    summarize(trades, "Account", selected.account, (trade) => trade.account === selected.account),
    summarize(trades, "Market", market, (trade) => (trade.market?.trim() || "Unspecified market") === market),
  ];
}
