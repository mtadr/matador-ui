import React from "react";
import { TrendingUp, Target } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { getOptionDescription } from '@/utils/option-utils';

type DailyPnLResults = Record<
  string,
  { pnl: number; trades: number; wins: number; losses: number }
>;
type OpenTrade = {
  symbol: string;
  qty: number;
  price: number;
  date: string;
  id: number;
};

export const DashboardPnlSummary = React.memo(function DashboardPnlSummary({
  dailyPnLResults,
  dailyOpenTrades,
}: {
  dailyPnLResults: DailyPnLResults;
  dailyOpenTrades: OpenTrade[];
}) {
  // Group open trades by symbol to avoid showing duplicates
  const groupedOpenTrades = React.useMemo(() => {
    const grouped: Record<string, {
      symbol: string;
      totalQty: number;
      avgPrice: number;
      earliestDate: string;
      earliestId: number;
    }> = {};

    dailyOpenTrades.forEach(trade => {
      if (!grouped[trade.symbol]) {
        grouped[trade.symbol] = {
          symbol: trade.symbol,
          totalQty: 0,
          avgPrice: 0,
          earliestDate: trade.date,
          earliestId: trade.id,
        };
      }

      const group = grouped[trade.symbol];

      // Calculate weighted average price
      const currentTotal = group.avgPrice * group.totalQty;
      const newTotal = currentTotal + (trade.price * trade.qty);
      group.totalQty += trade.qty;
      group.avgPrice = newTotal / group.totalQty;

      // Track earliest date and ID
      if (trade.date < group.earliestDate ||
          (trade.date === group.earliestDate && trade.id < group.earliestId)) {
        group.earliestDate = trade.date;
        group.earliestId = trade.id;
      }
    });

    return Object.values(grouped);
  }, [dailyOpenTrades]);

  // Calculate summary stats
  const totalPnL = Object.values(dailyPnLResults).reduce((sum, day) => sum + day.pnl, 0);
  const totalTrades = Object.values(dailyPnLResults).reduce((sum, day) => sum + day.trades, 0);
  const totalWins = Object.values(dailyPnLResults).reduce((sum, day) => sum + day.wins, 0);
  const totalLosses = Object.values(dailyPnLResults).reduce((sum, day) => sum + day.losses, 0);
  const winRate = totalTrades > 0 ? ((totalWins / (totalWins + totalLosses)) * 100) : 0;
  const profitableDays = Object.values(dailyPnLResults).filter(day => day.pnl > 0).length;
  const unprofitableDays = Object.values(dailyPnLResults).filter(day => day.pnl < 0).length;

  return (
    <div className="space-y-6">
      {/* Daily P&L Table */}
      <Card className="bg-panel rounded-[18px]">
        <CardHeader className="p-4 pb-3">
          <CardTitle className="flex items-center text-[15px] font-bold text-foreground">
            <TrendingUp className="mr-2 h-4 w-4 text-primary" />
            Daily Realized P&L
          </CardTitle>
        </CardHeader>
        <CardContent className="p-4 pt-0">
          <div className="overflow-x-auto max-h-[400px] overflow-y-auto">
            <table className="w-full text-sm">
              <thead>
                <tr>
                  <th className="text-left py-2.5 px-2 text-[11px] font-semibold uppercase tracking-wider text-card-sub">Date</th>
                  <th className="text-right py-2.5 px-2 text-[11px] font-semibold uppercase tracking-wider text-card-sub">P&L</th>
                  <th className="text-right py-2.5 px-2 text-[11px] font-semibold uppercase tracking-wider text-card-sub">Trades</th>
                  <th className="text-right py-2.5 px-2 text-[11px] font-semibold uppercase tracking-wider text-card-sub">Wins</th>
                  <th className="text-right py-2.5 px-2 text-[11px] font-semibold uppercase tracking-wider text-card-sub">Losses</th>
                  <th className="text-right py-2.5 px-2 text-[11px] font-semibold uppercase tracking-wider text-card-sub">W/L</th>
                </tr>
              </thead>
              <tbody>
                {Object.entries(dailyPnLResults)
                  .sort(([a], [b]) => b.localeCompare(a)) // Most recent first
                  .map(([date, { pnl, trades, wins, losses }], index) => {
                    const winRate = wins + losses > 0 ? (wins / (wins + losses)) * 100 : 0;
                    return (
                      <tr
                        key={date}
                        className={`hover:bg-hover transition-colors ${
                          index % 2 === 0 ? 'bg-elevated/50' : ''
                        }`}
                      >
                        <td className="py-3 px-2 text-foreground font-mono font-medium first:rounded-l-lg">
                          {new Date(date).toLocaleDateString('en-US', {
                            month: 'short',
                            day: 'numeric'
                          })}
                        </td>
                        <td className="py-3 px-2 text-right">
                          <Badge
                            variant={pnl >= 0 ? "default" : "destructive"}
                            className="text-sm font-semibold font-mono"
                          >
                            {pnl >= 0 ? '+' : ''}${pnl.toFixed(2)}
                          </Badge>
                        </td>
                        <td className="py-3 px-2 text-right text-muted-foreground font-mono">{trades}</td>
                        <td className="py-3 px-2 text-right text-primary font-mono font-medium">{wins}</td>
                        <td className="py-3 px-2 text-right text-destructive font-mono font-medium">{losses}</td>
                        <td className="py-3 px-2 text-right last:rounded-r-lg">
                          <span className={`text-xs font-semibold font-mono ${
                            winRate >= 50 ? 'text-primary' : 'text-destructive'
                          }`}>
                            {winRate.toFixed(0)}%
                          </span>
                        </td>
                      </tr>
                    );
                  })}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>

      {/* Open Trades Table */}
      {groupedOpenTrades.length > 0 && (
        <Card className="bg-panel rounded-[18px]">
          <CardHeader className="p-4 pb-3">
            <CardTitle className="flex items-center text-[15px] font-bold text-foreground">
              <Target className="mr-2 h-4 w-4 text-accent-cyan" />
              Open Positions
            </CardTitle>
          </CardHeader>
          <CardContent className="p-4 pt-0">
            <div className="overflow-x-auto max-h-[300px] overflow-y-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr>
                    <th className="text-left py-2.5 px-2 text-[11px] font-semibold uppercase tracking-wider text-card-sub">Symbol</th>
                    <th className="text-right py-2.5 px-2 text-[11px] font-semibold uppercase tracking-wider text-card-sub">Qty</th>
                    <th className="text-right py-2.5 px-2 text-[11px] font-semibold uppercase tracking-wider text-card-sub">Avg Entry Price</th>
                    <th className="text-right py-2.5 px-2 text-[11px] font-semibold uppercase tracking-wider text-card-sub">Entry Date</th>
                    <th className="text-right py-2.5 px-2 text-[11px] font-semibold uppercase tracking-wider text-card-sub">Days Held</th>
                  </tr>
                </thead>
                <tbody>
                  {groupedOpenTrades.map((trade, idx) => {
                    const daysHeld = Math.floor((new Date().getTime() - new Date(trade.earliestDate).getTime()) / (1000 * 60 * 60 * 24));
                    const parsedOption = getOptionDescription(trade.symbol);
                    const isOptionContract = parsedOption !== trade.symbol;

                    return (
                      <tr
                        key={trade.symbol + "-" + trade.earliestId + "-" + idx}
                        className={`hover:bg-hover transition-colors ${
                          idx % 2 === 0 ? 'bg-elevated/50' : ''
                        }`}
                      >
                        <td className="py-3 px-2 text-foreground font-bold first:rounded-l-lg">
                          <div>
                            <div>{isOptionContract ? parsedOption : trade.symbol}</div>
                            {isOptionContract && (
                              <div className="text-xs text-card-sub mt-1 font-mono" title="Original Symbol">
                                {trade.symbol}
                              </div>
                            )}
                          </div>
                        </td>
                        <td className="py-3 px-2 text-right text-foreground font-mono">{trade.totalQty}</td>
                        <td className="py-3 px-2 text-right text-foreground font-mono font-medium">
                          ${trade.avgPrice.toFixed(2)}
                        </td>
                        <td className="py-3 px-2 text-right text-muted-foreground font-mono">
                          {new Date(trade.earliestDate).toLocaleDateString('en-US', {
                            month: 'short',
                            day: 'numeric'
                          })}
                        </td>
                        <td className="py-3 px-2 text-right last:rounded-r-lg">
                          <Badge variant="cyan" className="text-xs font-mono">
                            {daysHeld}d
                          </Badge>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
});
