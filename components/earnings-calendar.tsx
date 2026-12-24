"use client"

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { format, parseISO, isToday, isTomorrow, isYesterday } from 'date-fns';
import type { EarningsCalendarDay, EarningsEvent, EarningsFocus, EarningsSession } from '@/types/earnings-events';
import { earningsSession } from '@/lib/kit/events';
import { isAbortError, useAbortableFetch } from '@/hooks/useAbortableFetch';
import {
  DEFAULT_CAP_POSITION,
  EarningsCapSlider,
  capAtPosition,
  formatCapFloor,
} from '@/components/earnings-cap-slider';

/**
 * Who reports this week — the dashboard's earnings widget, beside the
 * economic calendar. Reads `/api/earnings-calendar` (this ET week, names at
 * or above $10B market cap). A market-cap slider ($10B–$500B+, exponential,
 * default $100B) sets the floor; names the member holds or the research
 * watchlist ranks show at any floor. A symbol opens it on /trade.
 */

const SESSION_LABEL: Record<EarningsSession, string> = {
  BMO: 'Before open',
  AMC: 'After close',
  DMH: 'During hours',
};

const SESSION_TONE: Record<EarningsSession, string> = {
  BMO: 'bg-[rgba(34,211,238,0.14)] text-accent-cyan',
  AMC: 'bg-[rgba(168,85,247,0.16)] text-accent-purple',
  DMH: 'bg-[rgba(245,158,11,0.16)] text-accent-amber',
};

const FOCUS_LABEL: Record<EarningsFocus, string> = { held: 'Held', research: 'Watchlist' };

const FOCUS_TONE: Record<EarningsFocus, string> = {
  held: 'bg-[rgba(244,114,182,0.16)] text-accent-pink',
  research: 'bg-[rgba(245,158,11,0.16)] text-accent-amber',
};

// Display order within a day: before-open names first, then during-hours,
// then after-close; the service's cap ordering is kept inside each group.
const SESSION_RANK: Record<EarningsSession, number> = { BMO: 0, DMH: 1, AMC: 2 };

function formatCap(cap: number | null): string {
  if (cap == null) return '';
  if (cap >= 1e12) return `$${(cap / 1e12).toFixed(1)}T`;
  if (cap >= 1e9) return `$${Math.round(cap / 1e9)}B`;
  return `$${Math.round(cap / 1e6)}M`;
}

function formatEps(value: number | null): string {
  return value == null ? '' : value.toFixed(2);
}

function formatTabDate(dateString: string): string {
  try {
    const date = parseISO(dateString);
    if (isToday(date)) return 'Today';
    if (isTomorrow(date)) return 'Tomorrow';
    if (isYesterday(date)) return 'Yesterday';
    return format(date, 'EEE d');
  } catch {
    return dateString;
  }
}

function sortBySession(events: EarningsEvent[]): EarningsEvent[] {
  return [...events].sort((a, b) => {
    const ra = SESSION_RANK[earningsSession(a.time) ?? 'DMH'];
    const rb = SESSION_RANK[earningsSession(b.time) ?? 'DMH'];
    return ra - rb;
  });
}

/** The widget frame; `action` (the cap slider) sits right of the title. */
function Shell({ children, action }: { children: React.ReactNode; action?: React.ReactNode }) {
  return (
    <div className="bg-panel rounded-[18px] p-4">
      <div className="flex items-center justify-between gap-3 mb-3 min-w-0">
        <span className="text-[15px] font-bold text-foreground">Earnings</span>
        {action}
      </div>
      {children}
    </div>
  );
}

function EarningsRow({ event }: { event: EarningsEvent }) {
  const session = earningsSession(event.time);
  const cap = formatCap(event.marketCap);
  const eps = formatEps(event.epsEstimated);
  return (
    <div className="flex justify-between items-center gap-3 min-h-[54px] px-2.5 py-1.5 rounded-xl hover:bg-hover transition-colors">
      <div className="min-w-0">
        <div className="flex items-center gap-2">
          <Link
            href={`/trade?symbol=${encodeURIComponent(event.symbol)}`}
            title={`Trade ${event.symbol}`}
            className="text-[13.5px] text-foreground font-semibold font-mono hover:text-accent-purple transition-colors"
          >
            {event.symbol}
          </Link>
          {session && (
            <span className={`px-1.5 py-0.5 rounded-[7px] text-micro font-semibold uppercase tracking-wide ${SESSION_TONE[session]}`}>
              {SESSION_LABEL[session]}
            </span>
          )}
          {event.focus && (
            <span className={`px-1.5 py-0.5 rounded-[7px] text-micro font-semibold uppercase tracking-wide ${FOCUS_TONE[event.focus]}`}>
              {FOCUS_LABEL[event.focus]}
            </span>
          )}
        </div>
        {event.name && (
          <div className="text-[11px] text-card-sub truncate mt-1">{event.name}</div>
        )}
      </div>
      <div className="text-right shrink-0 text-meta font-mono space-y-1">
        {eps && <div className="text-muted-foreground">EPS est: {eps}</div>}
        {cap && <div className="text-card-sub">{cap}</div>}
      </div>
    </div>
  );
}

export function EarningsCalendar() {
  const [days, setDays] = useState<EarningsCalendarDay[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [pickedTab, setPickedTab] = useState<string>('');
  const [capPosition, setCapPosition] = useState(DEFAULT_CAP_POSITION);
  const capB = capAtPosition(capPosition);
  const { abortableFetch } = useAbortableFetch();

  useEffect(() => {
    const fetchEarnings = async () => {
      try {
        const response = await abortableFetch('/api/earnings-calendar');
        if (response.ok) {
          const result = await response.json();
          setDays(result.data || []);
          setError(null);
        } else {
          setError('Earnings calendar unavailable');
        }
      } catch (err) {
        if (isAbortError(err)) return;
        setError('Earnings calendar unavailable');
      } finally {
        setLoading(false);
      }
    };
    fetchEarnings();
  }, [abortableFetch]);

  const eventsByDate = useMemo(() => {
    const map: Record<string, EarningsEvent[]> = {};
    for (const day of days) {
      const floor = capB * 1e9;
      const rows = day.data.filter((e) => e.focus != null || (e.marketCap != null && e.marketCap >= floor));
      if (rows.length > 0) map[day.date] = sortBySession(rows);
    }
    return map;
  }, [days, capB]);
  const sortedDates = useMemo(() => Object.keys(eventsByDate).sort(), [eventsByDate]);

  // The picked day while the floor still lists it; otherwise today, failing
  // that the next report day, then the last past one.
  const activeTab = useMemo(() => {
    if (sortedDates.includes(pickedTab)) return pickedTab;
    const todayKey = format(new Date(), 'yyyy-MM-dd');
    if (sortedDates.includes(todayKey)) return todayKey;
    return sortedDates.find(d => d > todayKey) ?? sortedDates[sortedDates.length - 1] ?? '';
  }, [sortedDates, pickedTab]);

  if (loading) {
    return (
      <Shell>
        <div className="space-y-2">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="h-12 bg-elevated rounded-xl animate-pulse"></div>
          ))}
        </div>
      </Shell>
    );
  }

  if (error) {
    return (
      <Shell>
        <div className="text-muted-foreground text-sm text-center py-4">
          {error}
          <div className="text-[11px] text-card-sub mt-1">Try again later.</div>
        </div>
      </Shell>
    );
  }

  const slider = <EarningsCapSlider position={capPosition} onChange={setCapPosition} />;

  if (sortedDates.length === 0) {
    return (
      <Shell action={slider}>
        <div className="text-muted-foreground text-sm text-center py-4">
          No reports at {formatCapFloor(capB)} this week
        </div>
      </Shell>
    );
  }

  const activeEvents = activeTab ? eventsByDate[activeTab] || [] : [];

  return (
    <Shell action={slider}>
      <div className="flex mb-3 overflow-x-auto md:flex-wrap no-scrollbar">
        <div className="inline-flex items-center bg-elevated rounded-xl p-1 flex-nowrap md:flex-wrap min-w-max md:min-w-0">
          {sortedDates.map((dateKey) => (
            <button
              key={dateKey}
              onClick={() => setPickedTab(dateKey)}
              className={`px-3 py-1.5 text-xs font-semibold rounded-[10px] transition-colors whitespace-nowrap flex-shrink-0 ${
                activeTab === dateKey
                  ? 'bg-primary text-primary-foreground'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              {formatTabDate(dateKey)}
              <span className="ml-1.5 text-meta font-mono opacity-70">{eventsByDate[dateKey].length}</span>
            </button>
          ))}
        </div>
      </div>

      <div className="space-y-0.5">
        {activeEvents.length === 0 ? (
          <div className="text-muted-foreground text-sm text-center py-4">No large-cap reports for this date</div>
        ) : (
          activeEvents.map((event) => <EarningsRow key={`${event.symbol}-${event.date}`} event={event} />)
        )}
      </div>
    </Shell>
  );
}
