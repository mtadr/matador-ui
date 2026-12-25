'use client';

import { useCallback, useEffect, useState } from 'react';
import { Activity, BellRing, Calendar, ChevronLeft, ChevronRight, Coffee, Newspaper, TrendingUp, type LucideIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { isAbortError, useAbortableFetch } from '@/hooks/useAbortableFetch';
import { FLOW_CHANNELS, type FlowChannel, type FlowMessage, type flowFeed } from '@/lib/kit/flow';
import { cn } from '@/lib/utils';

type Feed = ReturnType<typeof flowFeed>;
type Filter = 'all' | FlowChannel;

const CHANNELS: Record<FlowChannel, { label: string; icon: LucideIcon; tint: string }> = {
  newsroom: { label: 'Newsroom', icon: Newspaper, tint: 'bg-[rgba(96,165,250,0.12)] text-accent-blue' },
  stockflow: { label: 'Stock Flow', icon: TrendingUp, tint: 'bg-[rgba(62,215,140,0.12)] text-primary' },
  optionsflow: { label: 'Options Flow', icon: Activity, tint: 'bg-[rgba(192,132,252,0.12)] text-accent-purple' },
  alerts: { label: 'Alerts', icon: BellRing, tint: 'bg-[rgba(234,179,8,0.12)] text-accent-amber' },
};

const REFRESH_MS = 30_000;

const clock = (iso: string) => new Date(iso).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', timeZone: 'America/New_York' });

/** Text with **bold** parts. */
const rich = (text: string) => text.split('**').map((part, i) => (i % 2 ? <strong key={i} className="font-semibold text-foreground">{part}</strong> : part));

function DateLabel({ date }: { date: string }) {
  const part = (options: Intl.DateTimeFormatOptions) => new Date(`${date}T12:00:00Z`).toLocaleDateString('en-US', { ...options, timeZone: 'UTC' }).toUpperCase();
  return (
    <span>
      <span className="font-100">{part({ weekday: 'short' })} </span>
      <span className="font-900">{part({ day: 'numeric' })}</span>
      <span className="font-500"> {part({ month: 'short' })} </span>
      <span className="font-100">{part({ year: 'numeric' })}</span>
    </span>
  );
}

function FilterPill({ active, label, count, tint, onClick }: { active: boolean; label: string; count: number; tint: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={cn(
        'inline-flex h-7 items-center gap-1.5 rounded-lg pl-2.5 pr-2 text-[12.5px] font-semibold transition-colors max-sm:tap-target',
        active ? tint : 'text-card-sub hover:bg-hover hover:text-foreground',
      )}
    >
      {label}
      <span className="font-mono text-meta opacity-60">{count}</span>
    </button>
  );
}

function MessageRow({ message, showChannel }: { message: FlowMessage; showChannel: boolean }) {
  const { label, icon: Icon, tint } = CHANNELS[message.channel];
  return (
    <li className="flex gap-2.5 rounded-xl px-3 py-2 transition-colors hover:bg-hover">
      <span className={cn('mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg', tint)}><Icon className="h-3.5 w-3.5" strokeWidth={2.25} /></span>
      <div className="min-w-0 flex-1">
        <div className="flex items-baseline gap-2">
          {showChannel && <span className={cn('shrink-0 rounded-md px-1.5 py-px text-micro font-semibold uppercase tracking-[0.06em]', tint)}>{label}</span>}
          <span className="truncate text-[12.5px] font-semibold text-foreground/90">{message.author}</span>
          <span className="ml-auto shrink-0 font-mono text-meta text-card-sub">{clock(message.posted_at)} <span className="opacity-60">ET</span></span>
        </div>
        <p className="mt-0.5 break-words text-[13.5px] leading-relaxed text-foreground/80">{rich(message.content)}</p>
        {message.fields.length > 0 && (
          <dl className="mt-1.5 grid grid-cols-2 gap-x-5 gap-y-2 rounded-lg bg-elevated px-3 py-2.5">
            {message.fields.map(({ name, value }) => (
              <div key={name} className="min-w-0">
                <dt className="text-micro font-semibold uppercase tracking-[0.06em] text-card-sub">{name}</dt>
                <dd className="mt-0.5 break-words font-mono text-[13px] text-foreground/90">{value}</dd>
              </div>
            ))}
          </dl>
        )}
      </div>
    </li>
  );
}

function NavButton({ label, icon: Icon, onClick, disabled }: { label: string; icon: LucideIcon; onClick: () => void; disabled: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      title={label}
      aria-label={label}
      className="flex h-10 w-10 items-center justify-center rounded-full bg-hover text-muted-foreground transition-colors hover:bg-chip hover:text-foreground disabled:cursor-not-allowed disabled:opacity-50"
    >
      <Icon className="h-4 w-4" />
    </button>
  );
}

export function FlowView() {
  /** The day picked, or null for the latest. */
  const [day, setDay] = useState<string | null>(null);
  const [filter, setFilter] = useState<Filter>('all');
  const [feed, setFeed] = useState<Feed | null>(null);
  const [error, setError] = useState<string | null>(null);
  const { abortableFetch } = useAbortableFetch();

  const load = useCallback(async () => {
    try {
      const res = await abortableFetch(`/api/flow${day ? `?date=${day}` : ''}`, { key: 'flow' });
      if (!res.ok) throw new Error('The feed did not load. Try again.');
      setFeed(await res.json());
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

  if (error && !feed) return <p className="p-6 text-destructive">{error}</p>;
  if (!feed) return <p className="p-6 text-muted-foreground">Loading feed…</p>;

  const isLatest = feed.next === null;
  const shown = feed.messages.filter((m) => filter === 'all' || m.channel === filter);
  const goBack = () => {
    setDay(feed.previous);
    window.scrollTo({ top: 0 });
  };
  return (
    <div className="w-full space-y-6 p-4 md:p-6">
      <div>
        <div className="flex flex-wrap items-center gap-4">
          <h1 className="flex flex-wrap items-center gap-3 text-4xl tracking-tighter text-foreground lg:text-5xl">
            <Coffee className="h-10 w-10 shrink-0 text-primary lg:h-12 lg:w-12" aria-hidden="true" />
            <span className="font-500">Flow</span>
            <span className="font-100 text-card-sub">for</span>
            <DateLabel date={feed.date} />
          </h1>
          <div className="flex items-center gap-2">
            <NavButton label="Previous day" icon={ChevronLeft} onClick={goBack} disabled={false} />
            <NavButton label="Jump to latest" icon={Calendar} onClick={() => setDay(null)} disabled={isLatest} />
            <NavButton label="Next day" icon={ChevronRight} onClick={() => setDay(feed.next)} disabled={isLatest} />
          </div>
        </div>
        <p className="mt-2 text-muted-foreground">Market news and large trades, grouped by day. Sample headlines: every one is made up.</p>
      </div>
      <div className="flex flex-wrap items-center gap-1.5">
        <FilterPill active={filter === 'all'} label="All" count={feed.messages.length} tint="bg-chip text-foreground" onClick={() => setFilter('all')} />
        {FLOW_CHANNELS.map((c) => (
          <FilterPill key={c} active={filter === c} label={CHANNELS[c].label} count={feed.counts[c]} tint={CHANNELS[c].tint} onClick={() => setFilter(c)} />
        ))}
      </div>
      <ul className="max-w-2xl">{shown.map((m) => <MessageRow key={m.id} message={m} showChannel={filter === 'all'} />)}</ul>
      <div className="flex max-w-2xl flex-col items-center gap-3 py-10">
        <Coffee className="h-8 w-8 text-muted-foreground/40" aria-hidden="true" />
        <p className="text-xs text-card-sub">{shown.length ? "That's everything for this day." : 'Nothing here yet today.'}</p>
        <Button variant="secondary" size="sm" onClick={goBack} className="min-h-10 rounded-[10px] text-xs"><ChevronLeft className="mr-1 h-3.5 w-3.5" />Previous day</Button>
      </div>
    </div>
  );
}
