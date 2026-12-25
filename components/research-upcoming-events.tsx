"use client"

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { format, parseISO } from 'date-fns';
import { isAbortError, useAbortableFetch } from '@/hooks/useAbortableFetch';

/**
 * The research briefing's "Upcoming events" and "Tonight's earnings risk"
 * lists, on the dashboard beside the calendars. Reads the latest row of
 * `/api/research/watchlist`; renders nothing when there is no briefing or it
 * carries neither list, since the calendars already cover the rest.
 */

interface BriefingSlice {
  run_date: string;
  briefing: {
    upcoming_events?: string[];
    earnings_tonight_risk?: string[];
  } | null;
}

function formatRunDate(runDate: string): string {
  try {
    return format(parseISO(runDate.slice(0, 10)), 'EEE MMM d');
  } catch {
    return runDate.slice(0, 10);
  }
}

export function ResearchUpcomingEvents() {
  const [row, setRow] = useState<BriefingSlice | null>(null);
  const [loading, setLoading] = useState(true);
  const { abortableFetch } = useAbortableFetch();

  useEffect(() => {
    const fetchBriefing = async () => {
      try {
        const response = await abortableFetch('/api/research/watchlist', { credentials: 'include' });
        if (response.ok) setRow(await response.json());
      } catch (err) {
        if (isAbortError(err)) return;
      } finally {
        setLoading(false);
      }
    };
    fetchBriefing();
  }, [abortableFetch]);

  if (loading) {
    return (
      <div className="bg-panel rounded-[18px] p-4">
        <div className="flex items-baseline gap-2.5 mb-3">
          <span className="text-[15px] font-bold text-foreground">Upcoming events</span>
          <span className="text-[11.5px] text-card-sub">Research</span>
        </div>
        <div className="space-y-2">
          {Array.from({ length: 3 }).map((_, i) => (
            <div key={i} className="h-8 bg-elevated rounded-xl animate-pulse"></div>
          ))}
        </div>
      </div>
    );
  }

  const events = row?.briefing?.upcoming_events ?? [];
  const tonight = row?.briefing?.earnings_tonight_risk ?? [];
  if (!row || (events.length === 0 && tonight.length === 0)) return null;

  return (
    <div className="bg-panel rounded-[18px] p-4">
      <div className="flex items-baseline justify-between gap-2.5 mb-3">
        <div className="flex items-baseline gap-2.5 min-w-0">
          <span className="text-[15px] font-bold text-foreground">Upcoming events</span>
          <span className="text-[11.5px] text-card-sub">Research · {formatRunDate(row.run_date)}</span>
        </div>
        <Link
          href="/research"
          className="text-[11px] font-semibold text-accent-purple hover:text-foreground transition-colors shrink-0"
        >
          Open briefing
        </Link>
      </div>

      {events.length > 0 && (
        <ul className="space-y-1.5">
          {events.map((item, i) => (
            <li key={i} className="text-xs text-muted-foreground leading-relaxed flex gap-2">
              <span className="text-muted-foreground/40 select-none">•</span>
              <span>{item}</span>
            </li>
          ))}
        </ul>
      )}

      {tonight.length > 0 && (
        <div className={events.length > 0 ? 'mt-3 pt-3 border-t border-border/40' : ''}>
          <div className="text-meta font-bold uppercase tracking-[0.14em] text-accent-amber mb-1.5">
            Tonight&apos;s earnings risk
          </div>
          <div className="text-xs text-muted-foreground leading-relaxed font-mono">{tonight.join(', ')}</div>
        </div>
      )}
    </div>
  );
}
