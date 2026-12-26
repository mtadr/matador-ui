'use client';

import { useEffect, useState } from 'react';
import { Telescope } from 'lucide-react';
import { BriefingGrid, MarketContextCard } from '@/app/research/research-briefing';
import { CARD_HEAD, type DailyWatchlistRow } from '@/app/research/research-types';
import { PageSkeleton } from '@/components/page-skeleton';
import { PriceChart } from '@/components/price-chart';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { isAbortError, useAbortableFetch } from '@/hooks/useAbortableFetch';
import { cn } from '@/lib/utils';

/** The morning briefing behind the dashboard's "Open briefing" link. */
export default function ResearchPage() {
  const [row, setRow] = useState<DailyWatchlistRow | null>(null);
  const [failed, setFailed] = useState(false);
  const { abortableFetch } = useAbortableFetch();

  useEffect(() => {
    abortableFetch('/api/research/watchlist')
      .then(async (res) => (res.ok ? setRow(await res.json()) : setFailed(true)))
      .catch((err) => { if (!isAbortError(err)) setFailed(true); });
  }, [abortableFetch]);

  return (
    <div className="w-full px-3 py-4 sm:p-6 space-y-4 sm:space-y-6">
      <div>
        <h1 className="text-4xl lg:text-5xl text-foreground tracking-tighter flex items-center gap-3 flex-wrap">
          <Telescope className="h-8 w-8 lg:h-10 lg:w-10" />
          <span className="font-500">Research</span>
          {row && (
            <>
              <span className="font-100 text-card-sub">for</span>
              <DateLabel date={row.run_date} />
            </>
          )}
        </h1>
        <p className="mt-2 text-muted-foreground">Sample morning briefing, written from the kit&apos;s made-up prices.</p>
      </div>
      {failed && <p className="text-sm text-destructive">The briefing did not load. Reload the page to try again.</p>}
      {!row && !failed && <PageSkeleton variant="chart" header={false} statusText="Loading briefing…" />}
      {row && <Briefing row={row} />}
    </div>
  );
}

function Briefing({ row }: { row: DailyWatchlistRow }) {
  return (
    <>
      <div className="grid gap-3 sm:gap-4 lg:grid-cols-2">
        <MarketContextCard row={row} narrate={null} isActive={false} />
        <Card className="overflow-hidden rounded-[18px]">
          <CardHeader className={cn(CARD_HEAD, 'pb-2')}>
            <div className="text-meta font-bold uppercase tracking-[0.14em] text-accent-amber">
              SPY · <span className="font-mono">{row.run_date}</span>
            </div>
          </CardHeader>
          <CardContent className="px-1.5 pt-0 pb-1.5 sm:px-6 sm:pb-4">
            <div className="h-[300px] sm:h-[280px] rounded-xl overflow-hidden bg-elevated">
              <PriceChart ticker="SPY" />
            </div>
          </CardContent>
        </Card>
      </div>
      {row.briefing && <BriefingGrid briefing={row.briefing} activeNarrationId={null} narrateFor={() => null} />}
      <p className="text-xs text-muted-foreground leading-relaxed max-w-4xl">
        Everything on this page is sample data. It is not investment advice or a recommendation to buy or sell anything.
      </p>
    </>
  );
}

function DateLabel({ date }: { date: string }) {
  const part = (options: Intl.DateTimeFormatOptions) => new Date(`${date}T12:00:00Z`).toLocaleDateString('en-US', { ...options, timeZone: 'UTC' });
  return (
    <span>
      <span className="font-100">{part({ weekday: 'short' }).toUpperCase()} </span>
      <span className="font-900">{part({ day: 'numeric' })}</span>
      <span className="font-500"> {part({ month: 'short' }).toUpperCase()} </span>
      <span className="font-100">{part({ year: 'numeric' })}</span>
    </span>
  );
}
