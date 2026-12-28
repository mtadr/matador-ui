'use client';

import { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Calendar, ChevronLeft, ChevronRight, Lock, Telescope } from 'lucide-react';
import { BriefingGrid, MarketContextCard } from '@/app/research/research-briefing';
import { CARD_HEAD, type DailyWatchlistRow } from '@/app/research/research-types';
import { WatchlistSection } from '@/app/research/research-watchlist';
import { EmptyState } from '@/components/empty-state';
import { ArchiveLock, MembersPanel } from '@/components/kit/research-lock';
import { PageSkeleton } from '@/components/page-skeleton';
import { PriceChart } from '@/components/price-chart';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { isAbortError, useAbortableFetch } from '@/hooks/useAbortableFetch';
import { researchDays } from '@/lib/kit/briefing';
import { cn } from '@/lib/utils';

const label = (day: string, options: Intl.DateTimeFormatOptions) => new Date(`${day}T12:00:00Z`).toLocaleDateString('en-US', { ...options, timeZone: 'UTC' });

/** The morning briefing and its ranked picks. Trade ideas and older days are locked, as on a public site. */
export default function ResearchPage() {
  return <Suspense><Research /></Suspense>;
}

function Research() {
  const [{ days, archive }] = useState(() => researchDays());
  const wanted = useSearchParams().get('date');
  const day = wanted && /^\d{4}-\d{2}-\d{2}$/.test(wanted) ? wanted : days[0];
  return (
    <div className="w-full space-y-4 px-3 py-4 pb-20 sm:space-y-6 sm:p-6 md:pb-6">
      <div>
        <div className="flex flex-wrap items-center gap-4">
          <h1 className="flex flex-wrap items-center gap-3 text-4xl tracking-tighter text-foreground lg:text-5xl">
            <Telescope className="h-8 w-8 lg:h-10 lg:w-10" />
            <span className="font-500">Research</span>
            <span className="font-100 text-card-sub">for</span>
            <DateLabel date={day} />
          </h1>
          <DayButtons day={day} days={days} archive={archive} />
        </div>
        <p className="mt-2 text-muted-foreground">Sample morning briefing. The picks, scores and prices are made for demo.</p>
      </div>
      <DayChips day={day} days={days} archive={archive} />
      {day <= archive ? <ArchiveLock day={label(day, { month: 'long', day: 'numeric', year: 'numeric' })} />
        : days.includes(day) ? <DayBriefing key={day} day={day} latest={day === days[0]} />
          : <EmptyState icon={Telescope} title="No briefing for this day" description="The market was closed. Pick another day above." />}
    </div>
  );
}

interface DayProps {
  day: string;
  days: string[];
  archive: string;
}

const hrefOf = (day: string, days: string[]) => (day === days[0] ? '/research' : `/research?date=${day}`);

function DayButtons({ day, days, archive }: DayProps) {
  const older = days.find((d) => d < day) ?? archive;
  const newer = days.findLast((d) => d > day);
  const buttons = [
    { title: 'Previous day', icon: ChevronLeft, to: day <= archive ? null : older },
    { title: 'Jump to latest', icon: Calendar, to: day === days[0] ? null : days[0] },
    { title: 'Next day', icon: ChevronRight, to: newer ?? null },
  ];
  const look = 'flex h-10 w-10 items-center justify-center rounded-full bg-hover text-muted-foreground';
  return (
    <div className="flex items-center gap-2">
      {buttons.map(({ title, icon: Icon, to }) => (to
        ? <Link key={title} href={hrefOf(to, days)} title={title} aria-label={title} className={cn(look, 'transition-colors hover:bg-chip hover:text-foreground')}><Icon className="h-4 w-4" /></Link>
        : <span key={title} aria-hidden="true" className={cn(look, 'opacity-50')}><Icon className="h-4 w-4" /></span>))}
    </div>
  );
}

function DayChips({ day, days, archive }: DayProps) {
  const chip = 'inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-[10px] px-3 text-xs font-semibold transition-colors';
  return (
    <nav aria-label="Research days" className="flex gap-1.5 overflow-x-auto [scrollbar-width:none]">
      {days.map((d) => (
        <Link key={d} href={hrefOf(d, days)} aria-current={d === day ? 'page' : undefined} className={cn(chip, d === day ? 'bg-primary text-primary-foreground' : 'bg-panel text-muted-foreground hover:bg-hover hover:text-foreground')}>
          {label(d, { month: 'short', day: 'numeric' })}
        </Link>
      ))}
      <Link href={hrefOf(archive, days)} aria-current={day <= archive ? 'page' : undefined} className={cn(chip, 'text-accent-purple', day <= archive ? 'bg-[rgba(192,132,252,0.22)]' : 'bg-[rgba(192,132,252,0.10)] hover:bg-[rgba(192,132,252,0.18)]')}>
        <Lock className="h-3 w-3" aria-hidden="true" />Archive
      </Link>
    </nav>
  );
}

const silent = () => null;

function DayBriefing({ day, latest }: { day: string; latest: boolean }) {
  const [row, setRow] = useState<DailyWatchlistRow | null>(null);
  const [failed, setFailed] = useState(false);
  const { abortableFetch } = useAbortableFetch();

  useEffect(() => {
    abortableFetch(`/api/research/watchlist?date=${day}`)
      .then(async (res) => (res.ok ? setRow(await res.json()) : setFailed(true)))
      .catch((err) => { if (!isAbortError(err)) setFailed(true); });
  }, [abortableFetch, day]);

  if (failed) return <p className="text-sm text-destructive">The briefing did not load. Reload the page to try again.</p>;
  if (!row) return <PageSkeleton variant="chart" header={false} statusText="Loading watchlist…" />;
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
              <PriceChart ticker="SPY" dateAnchor={latest ? undefined : day} />
            </div>
          </CardContent>
        </Card>
      </div>
      {row.briefing && <BriefingGrid briefing={row.briefing} activeNarrationId={null} narrateFor={silent} />}
      <WatchlistSection entries={row.entries} activeNarrationId={null} narrateFor={silent} />
      <MembersPanel />
      <p className="text-xs text-muted-foreground leading-relaxed max-w-4xl">
        Everything on this page is sample data. It is not investment advice or a recommendation to buy or sell anything.
      </p>
    </>
  );
}

function DateLabel({ date }: { date: string }) {
  return (
    <span>
      <span className="font-100">{label(date, { weekday: 'short' }).toUpperCase()} </span>
      <span className="font-900">{label(date, { day: 'numeric' })}</span>
      <span className="font-500"> {label(date, { month: 'short' }).toUpperCase()} </span>
      <span className="font-100">{label(date, { year: 'numeric' })}</span>
    </span>
  );
}
