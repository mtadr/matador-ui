'use client';

import { useState } from 'react';
import { Activity, BellRing, ChevronLeft, Coffee, Newspaper, TrendingUp, type LucideIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { FLOW_CHANNELS, type FlowChannel, type FlowMessage, type flowFeed } from '@/lib/kit/flow';
import { cn } from '@/lib/utils';

export type Feed = ReturnType<typeof flowFeed>;
type Filter = 'all' | FlowChannel;

const CHANNELS: Record<FlowChannel, { label: string; icon: LucideIcon; tint: string }> = {
  newsroom: { label: 'Newsroom', icon: Newspaper, tint: 'bg-[rgba(96,165,250,0.12)] text-accent-blue' },
  stockflow: { label: 'Stock Flow', icon: TrendingUp, tint: 'bg-[rgba(62,215,140,0.12)] text-primary' },
  optionsflow: { label: 'Options Flow', icon: Activity, tint: 'bg-[rgba(192,132,252,0.12)] text-accent-purple' },
  alerts: { label: 'Alerts', icon: BellRing, tint: 'bg-[rgba(234,179,8,0.12)] text-accent-amber' },
};

const clock = (iso: string) => new Date(iso).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', timeZone: 'America/New_York' });

/** Text with **bold** parts. */
const rich = (text: string) => text.split('**').map((part, i) => (i % 2 ? <strong key={i} className="font-semibold text-foreground">{part}</strong> : part));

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

/** The day's news and large trades: the right side of the Flow page. */
export function FlowFeed({ feed, onPreviousDay }: { feed: Feed; onPreviousDay: () => void }) {
  const [filter, setFilter] = useState<Filter>('all');
  const shown = feed.messages.filter((m) => filter === 'all' || m.channel === filter);
  return (
    <div className="space-y-3 px-3 py-4 md:px-6">
      <div className="flex flex-wrap items-center gap-1.5">
        <FilterPill active={filter === 'all'} label="All" count={feed.messages.length} tint="bg-chip text-foreground" onClick={() => setFilter('all')} />
        {FLOW_CHANNELS.map((c) => (
          <FilterPill key={c} active={filter === c} label={CHANNELS[c].label} count={feed.counts[c]} tint={CHANNELS[c].tint} onClick={() => setFilter(c)} />
        ))}
      </div>
      <p className="px-2 text-xs text-card-sub">Sample headlines, written for this demo. None are real news.</p>
      <ul className="max-w-3xl">{shown.map((m) => <MessageRow key={m.id} message={m} showChannel={filter === 'all'} />)}</ul>
      <div className="flex max-w-3xl flex-col items-center gap-3 py-10">
        <Coffee className="h-8 w-8 text-muted-foreground/40" aria-hidden="true" />
        <p className="text-xs text-card-sub">{shown.length ? "That's everything for this day." : 'Nothing here yet today.'}</p>
        <Button variant="secondary" size="sm" onClick={onPreviousDay} className="min-h-10 rounded-[10px] text-xs"><ChevronLeft className="mr-1 h-3.5 w-3.5" />Previous day</Button>
      </div>
    </div>
  );
}
