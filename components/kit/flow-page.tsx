'use client';

import { useCallback, useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, Coffee, Radio, Search, X } from 'lucide-react';
import { AuditLogSidebar } from '@/components/audit-log-sidebar';
import { FullPageView } from '@/components/full-page-view';
import { FlowFeed, type Feed } from '@/components/kit/flow-feed';
import { SignalView } from '@/components/kit/signal-view';
import { AuditLogButton, SignalDetailPhoneHeader, SignalHeaderChips } from '@/components/signal-detail-header';
import { PageSkeleton } from '@/components/page-skeleton';
import { NotificationItem } from '@/components/signal-item';
import { Button } from '@/components/ui/button';
import { isAbortError, useAbortableFetch } from '@/hooks/useAbortableFetch';
import type { FlowSignal } from '@/lib/kit/signals';

const REFRESH_MS = 30_000;

/** One day of the feed and its signals. `day` null is the latest day. */
function useFlowDay(day: string | null) {
  const [data, setData] = useState<{ feed: Feed; signals: FlowSignal[] } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const { abortableFetch } = useAbortableFetch();
  const load = useCallback(async () => {
    try {
      const read = async (path: string) => {
        const res = await abortableFetch(`/api/${path}`, { key: path.split('?')[0] });
        if (!res.ok) throw new Error('This page did not load. Try again.');
        return res.json();
      };
      const feed: Feed = await read(`flow${day ? `?date=${day}` : ''}`);
      const { signals } = await read(`flow/signals?date=${feed.date}`);
      setData({ feed, signals });
      setError(null);
    } catch (err) {
      if (!isAbortError(err)) setError((err as Error).message);
    }
  }, [abortableFetch, day]);
  useEffect(() => {
    void load();
    const timer = setInterval(load, REFRESH_MS);
    return () => clearInterval(timer);
  }, [load]);
  return { data, error };
}

const dayLabel = (date: string) => new Date(`${date}T12:00:00Z`).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' });

function DayNav({ feed, onPick }: { feed: Feed | undefined; onPick: (day: string | null) => void }) {
  const button = 'h-10 w-10 rounded-[10px] p-0 text-muted-foreground/60 hover:text-foreground';
  return (
    <div className="flex items-center justify-between px-4 py-1.5">
      <Button variant="ghost" size="sm" aria-label="Previous day" className={button} disabled={!feed} onClick={() => feed && onPick(feed.previous)}><ChevronLeft className="h-4 w-4" /></Button>
      <span className="text-xs font-semibold uppercase tracking-[0.08em] text-muted-foreground">{feed ? dayLabel(feed.date) : '…'}</span>
      <Button variant="ghost" size="sm" aria-label="Next day" className={button} disabled={!feed?.next} onClick={() => feed && onPick(feed.next)}><ChevronRight className="h-4 w-4" /></Button>
    </div>
  );
}

function SearchBox({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  return (
    <div className="relative flex items-center">
      <Search className="pointer-events-none absolute left-3.5 h-4 w-4 text-muted-foreground/60" aria-hidden="true" />
      <input
        type="text" value={value} onChange={(e) => onChange(e.target.value)} placeholder="Search signals…" aria-label="Search signals"
        className="h-10 w-full rounded-xl bg-panel pl-10 pr-11 text-sm placeholder:text-muted-foreground/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40"
      />
      {value && <button type="button" onClick={() => onChange('')} aria-label="Clear search" className="absolute right-0 flex h-10 w-10 items-center justify-center"><X className="h-3.5 w-3.5 text-muted-foreground" /></button>}
    </div>
  );
}

function SignalList({ signals, selected, searching, onSelect }: { signals: FlowSignal[]; selected: number | null; searching: boolean; onSelect: (id: number) => void }) {
  if (signals.length === 0) {
    return (
      <div className="flex flex-col items-center p-6 text-center">
        <Radio className="mb-3 h-5 w-5 text-muted-foreground" aria-hidden="true" />
        <p className="text-sm font-medium">{searching ? 'No signals match' : 'No signals yet'}</p>
        <p className="mt-1 text-xs text-muted-foreground">{searching ? 'Try a symbol, such as SPY.' : 'The first ones show after the open.'}</p>
      </div>
    );
  }
  return <div className="flex flex-col gap-0.5 px-2 py-1">{signals.map((s) => <NotificationItem key={s.id} notification={s} isSelected={selected === s.id} onClick={() => onSelect(s.id)} />)}</div>;
}

export function FlowPage() {
  const [day, setDay] = useState<string | null>(null);
  const [selected, setSelected] = useState<number | null>(null);
  const [search, setSearch] = useState('');
  const [auditOpen, setAuditOpen] = useState(false);
  /** Phones show one side at a time; the title switches between them. */
  const [phoneView, setPhoneView] = useState<'signals' | 'flow'>('signals');
  const { data, error } = useFlowDay(day);
  if (!data && error) return <p className="p-6 text-destructive">{error}</p>;

  // The page's own bars stay on screen while the day loads.
  const feed = data?.feed;
  const signals = data?.signals ?? [];
  const term = search.trim().toLowerCase();
  const shown = signals.filter((s) => [s.ticker, s.comment, s.channel_name, s.action].some((v) => v?.toLowerCase().includes(term)));
  const signal = signals.find((s) => s.id === selected);
  const auditHasError = signal?.audit.some((row) => row.is_error) ?? false;
  const pickDay = (next: string | null) => {
    setSelected(null);
    setDay(next);
  };
  const detail = signal && <SignalView signal={signal} onOpenRelated={(r) => { setDay(r.date); setSelected(r.id); }} />;
  const list = !data ? <p className="py-4 text-center text-sm text-muted-foreground">Loading…</p> : <SignalList signals={shown} selected={selected} searching={term !== ''} onSelect={setSelected} />;
  const news = !feed ? <div className="px-3 py-4 md:px-6"><PageSkeleton header={false} statusText="Loading feed…" /></div> : <FlowFeed feed={feed} onPreviousDay={() => pickDay(feed.previous)} />;
  const other = phoneView === 'signals' ? 'Flow' : 'Signals';
  return (
    <>
      <div className="w-full md:hidden">
        {signal ? (
          <>
            <div className="sticky top-0 z-10 bg-background">
              <SignalDetailPhoneHeader notification={signal} auditOpen={auditOpen} auditHasError={auditHasError} onBack={() => setSelected(null)} onOpenAudit={() => setAuditOpen(true)} />
            </div>
            <div className="p-4">{detail}</div>
          </>
        ) : (
          <>
            <div className="sticky top-0 z-10 bg-background">
              <button type="button" onClick={() => setPhoneView(phoneView === 'signals' ? 'flow' : 'signals')} aria-label={`Show ${other}`} className="flex min-h-12 w-full touch-manipulation items-center gap-2 px-4 text-[17px] font-bold tracking-tight">
                <Coffee className="h-[18px] w-[18px] text-primary" aria-hidden="true" />{phoneView === 'signals' ? 'Signals' : 'Flow'}
                <span className="ml-auto text-xs font-semibold text-card-sub">Show {other}</span>
              </button>
              {phoneView === 'signals' && <div className="px-3"><SearchBox value={search} onChange={setSearch} /></div>}
              <DayNav feed={feed} onPick={pickDay} />
            </div>
            {phoneView === 'signals' ? list : news}
          </>
        )}
      </div>

      <div className="hidden h-dvh w-full overflow-hidden md:flex">
        <aside className="flex w-[380px] shrink-0 flex-col overflow-hidden">
          <div className="shrink-0 p-3 pt-4">
            <button type="button" onClick={() => setSelected(null)} aria-label="Back to the Flow feed" className="mb-3 flex items-center gap-2 rounded-[10px] px-1 text-[19px] font-bold tracking-tight transition-opacity hover:opacity-80">
              <Coffee className="h-5 w-5 shrink-0 text-primary" aria-hidden="true" />Flow
            </button>
            <SearchBox value={search} onChange={setSearch} />
          </div>
          <DayNav feed={feed} onPick={pickDay} />
          <div className="flex-1 overflow-y-auto">{list}</div>
        </aside>
        <section key={signal?.id ?? feed?.date} className="flex-1 overflow-y-auto rounded-l-3xl bg-panel">
          {signal ? (
            <>
              <div className="flex items-start justify-between gap-3 px-8 pb-2 pt-3">
                <SignalHeaderChips notification={signal} />
                <AuditLogButton label="Audit log" open={auditOpen} hasError={auditHasError} onClick={() => setAuditOpen(true)} className="h-7 px-2.5" />
              </div>
              <div className="p-6 pt-4 md:px-8">{detail}</div>
            </>
          ) : news}
        </section>
      </div>

      <FullPageView open={auditOpen && !!signal} onClose={() => setAuditOpen(false)} side="right" title={signal ? `Audit log — ${signal.ticker}` : 'Audit log'}>
        {signal && <AuditLogSidebar key={signal.id} logs={signal.audit} />}
      </FullPageView>
    </>
  );
}
