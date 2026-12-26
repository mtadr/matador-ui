'use client';

import { useMemo, useState } from 'react';
import { Coins, Info } from 'lucide-react';
import { DashboardSkeleton } from '@/components/dashboard-skeleton';
import { EmptyState } from '@/components/empty-state';
import { Specimen } from '@/components/kit/gallery/specimen';
import { PageSkeleton } from '@/components/page-skeleton';
import { PriceChart } from '@/components/price-chart';
import { AccountTag, ErrorState, LoadingRows, ModeChip, RowCard, RowSwitch } from '@/components/strategies/section-ui';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { latestFlowDay } from '@/lib/kit/flow';
import { cn } from '@/lib/utils';

const TRADES = [['SPY', '2', '3.10', '+$124'], ['NVDA', '1', '4.85', '−$38'], ['AAPL', '3', '2.20', '+$96']];

export function Rows() {
  const [on, setOn] = useState(true);
  return (
    <>
      <Specimen name="Card" file="components/ui/card.tsx" className="block">
        <Card className="bg-elevated"><CardHeader><CardTitle>Buying power</CardTitle><CardDescription>Across paper accounts</CardDescription></CardHeader><CardContent className="font-mono text-2xl font-bold">$24,310</CardContent></Card>
      </Specimen>
      <Specimen name="Row card" file="components/strategies/section-ui.tsx" className="block">
        <RowCard className="flex items-center justify-between gap-3 bg-elevated py-3 pl-4 pr-2">
          <div className="min-w-0 space-y-1.5"><p className="flex items-center gap-2 text-sm font-semibold">SPY morning calls<ModeChip mode="paper" dim={!on} /></p><AccountTag account="PAPER-DEMO-01" color="#60a5fa" dim={!on} /></div>
          <RowSwitch checked={on} onCheckedChange={() => setOn(!on)} label="Sample row" />
        </RowCard>
      </Specimen>
      <Specimen name="Table" file="components/ui/table.tsx" wide className="block">
        <Table>
          <TableHeader><TableRow>{['Symbol', 'Quantity', 'Price', 'P&L'].map((h) => <TableHead key={h}>{h}</TableHead>)}</TableRow></TableHeader>
          <TableBody>
            {TRADES.map(([symbol, quantity, price, pnl]) => (
              <TableRow key={symbol}><TableCell className="font-semibold">{symbol}</TableCell><TableCell className="font-mono">{quantity}</TableCell><TableCell className="font-mono">{price}</TableCell><TableCell className={cn('font-mono', pnl.startsWith('+') ? 'text-primary' : 'text-destructive')}>{pnl}</TableCell></TableRow>
            ))}
          </TableBody>
        </Table>
      </Specimen>
    </>
  );
}

export function States() {
  return (
    <>
      <Specimen name="Empty" file="components/empty-state.tsx" className="block"><EmptyState icon={Coins} size="sm" title="No open trades" description="Trades you place show up here." /></Specimen>
      <Specimen name="Empty, for a large panel" file="components/empty-state-tape.tsx" className="block"><EmptyState variant="tape" size="sm" title="No trades this day" description="Pick another day to see its trades." /></Specimen>
      <Specimen name="Loading, rows" file="components/strategies/section-ui.tsx" className="block"><div className="rounded-[14px] bg-background p-2"><LoadingRows count={2} /></div></Specimen>
      <Specimen name="Error" file="components/strategies/section-ui.tsx" className="block"><ErrorState title="This did not load" message="Check your connection and try again." onRetry={() => undefined} /></Specimen>
      <Specimen name="Loading, dashboard" file="components/dashboard-skeleton.tsx" wide className="block"><div className="rounded-[14px] bg-background p-4"><DashboardSkeleton /></div></Specimen>
      <Specimen name="Loading, list page" file="components/page-skeleton.tsx" className="block"><div className="rounded-[14px] bg-background p-4"><PageSkeleton statusText="Loading positions…" /></div></Specimen>
      <Specimen name="Loading, chart page" file="components/page-skeleton.tsx" className="block"><div className="rounded-[14px] bg-background p-4"><PageSkeleton variant="chart" statusText="Loading briefing…" /></div></Specimen>
      <Specimen name="Alerts" file="components/ui/alert.tsx" wide className="grid gap-3 md:grid-cols-2">
        <Alert><Info className="h-4 w-4" /><AlertTitle>The market is closed</AlertTitle><AlertDescription>Orders wait until the next open.</AlertDescription></Alert>
        <Alert variant="destructive"><Info className="h-4 w-4" /><AlertTitle>Order rejected</AlertTitle><AlertDescription>There is not enough buying power.</AlertDescription></Alert>
      </Specimen>
    </>
  );
}

export function Charts() {
  const day = useMemo(() => latestFlowDay(Date.now()), []);
  return (
    <Specimen name="Price chart" file="components/price-chart.tsx" wide className="block">
      <div className="h-[360px] overflow-hidden rounded-[14px] bg-[#0F0F0F]"><PriceChart ticker="SPY" dateAnchor={day} /></div>
    </Specimen>
  );
}
