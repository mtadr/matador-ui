'use client';

import { useContext, useEffect, useState } from 'react';
import { observer } from 'mobx-react-lite';
import { EmptyState } from '@/components/empty-state';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { AppContext } from '@/contexts/context';
import { isAbortError, useAbortableFetch } from '@/hooks/useAbortableFetch';
import { cn } from '@/lib/utils';
import { parseOptionSymbol } from '@/utils/option-utils';

interface Holding {
  id: number;
  symbol: string;
  quantity: number;
  mark: number;
  dte: number;
  'account-number': string;
  'underlying-symbol': string;
  'average-open-price': string;
  'cost-basis': number;
  'unrealized-pnl': number;
  'unrealized-pnl-pct': number | null;
  'days-held': number;
}

const REFRESH_MS = 15_000;

const money = (n: number) => `$${Math.abs(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const signed = (n: number) => `${n < 0 ? '−' : '+'}${money(n)}`;
const tone = (n: number) => (n < 0 ? 'text-destructive' : 'text-primary');

function HoldingCard({ holding: h }: { holding: Holding }) {
  const option = parseOptionSymbol(h.symbol);
  return (
    <li className="space-y-2 rounded-[14px] bg-elevated px-3.5 py-3">
      <div className="flex items-center justify-between gap-2">
        <span className="text-sm font-bold">{h['underlying-symbol']}</span>
        <span className={cn('font-mono text-xs font-semibold', tone(h['unrealized-pnl']))}>
          {signed(h['unrealized-pnl'])}{h['unrealized-pnl-pct'] !== null && ` (${h['unrealized-pnl-pct'].toFixed(1)}%)`}
        </span>
      </div>
      <p className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted-foreground">
        <span className="font-mono font-semibold text-foreground">{option ? `${Number(option.strike)}${option.typeCode}` : h.symbol}</span>
        <span>{h.dte} DTE</span>
        <span className="font-mono">{h.quantity}x @ <span className="text-foreground">${h['average-open-price']}</span></span>
        <span>Mark <span className="font-mono text-foreground">${h.mark.toFixed(2)}</span></span>
        <span>{h['days-held']}d held</span>
      </p>
    </li>
  );
}

/** The live account's open trades. The kit shows them and cannot trade them. */
export const LiveHoldings = observer(function LiveHoldings() {
  const context = useContext(AppContext);
  const account = context.isAllAccounts ? null : context.accountNumbers[context.selectedAccountIndex ?? 0];
  const [holdings, setHoldings] = useState<Holding[] | null>(null);
  const { abortableFetch } = useAbortableFetch();

  useEffect(() => {
    const load = async () => {
      try {
        const res = await abortableFetch(`/api/paper-accounts/holdings?kind=live${account ? `&account=${account}` : ''}`, { key: 'live-holdings' });
        setHoldings((await res.json()).holdings);
      } catch (err) {
        if (!isAbortError(err)) setHoldings((known) => known ?? []);
      }
    };
    void load();
    const timer = setInterval(load, REFRESH_MS);
    return () => clearInterval(timer);
  }, [abortableFetch, account]);

  if (!holdings) return null;
  const cost = holdings.reduce((n, h) => n + h['cost-basis'], 0);
  const profit = holdings.reduce((n, h) => n + h['unrealized-pnl'], 0);
  return (
    <section className="space-y-4" aria-label="Live holdings">
      {holdings.length === 0 ? (
        <Card>
          <CardContent className="p-0">
            <EmptyState
              size="lg"
              variant="tape"
              title="No open live positions"
              description="Live positions across every connected account land here, with their prices and profit or loss."
            />
          </CardContent>
        </Card>
      ) : (
        <>
          <div className="space-y-1">
            <h2 className="flex items-center gap-2 text-xl font-bold tracking-[-0.02em]">
              Live holdings <Badge className="px-1.5 py-0 text-micro tracking-[0.06em]">LIVE</Badge>
            </h2>
            <p className="text-sm text-muted-foreground">
              {holdings.length} open position{holdings.length === 1 ? '' : 's'} · Cost <span className="font-mono text-foreground">{money(cost)}</span>
              {' · '}<span className={cn('font-mono font-semibold', tone(profit))}>{signed(profit)}</span> · Sample account, view only
            </p>
          </div>
          <Card className="rounded-[18px] bg-[rgba(62,215,140,0.05)]">
            <CardHeader><CardTitle className="font-mono text-base">{holdings[0]['account-number']}</CardTitle></CardHeader>
            <CardContent>
              <ul className="grid grid-cols-1 gap-x-6 gap-y-4 md:grid-cols-2 lg:grid-cols-3">{holdings.map((h) => <HoldingCard key={h.id} holding={h} />)}</ul>
            </CardContent>
          </Card>
        </>
      )}
    </section>
  );
});
