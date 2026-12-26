'use client';

import { useEffect, useState } from 'react';
import { NotebookPen } from 'lucide-react';
import { isAbortError, useAbortableFetch } from '@/hooks/useAbortableFetch';

const COLORS: Record<string, string> = {
  red: '#f87171', orange: '#fb923c', rose: '#fb7185', emerald: '#34d399', green: '#4ade80', sky: '#38bdf8',
  lime: '#a3e635', amber: '#fbbf24', yellow: '#facc15', teal: '#2dd4bf', cyan: '#22d3ee', blue: '#60a5fa',
  indigo: '#818cf8', violet: '#a78bfa', purple: '#c084fc', fuchsia: '#e879f9', pink: '#f472b6',
};

/** The note color of each day that has a journal note. Reads again when `notes` or the account changes. */
export function useJournalDays(notes: unknown, account: unknown): Record<string, string> {
  const [days, setDays] = useState<Record<string, string>>({});
  const { abortableFetch } = useAbortableFetch();
  useEffect(() => {
    abortableFetch('/api/trading-journal/days', { key: 'journal-days' })
      .then((res) => (res.ok ? res.json() : {}))
      .then((body: { days?: Record<string, string> }) => setDays(body.days ?? {}))
      .catch((err) => {
        if (!isAbortError(err)) setDays({});
      });
  }, [notes, account, abortableFetch]);
  return days;
}

/** Marks a calendar day that has a journal note. */
export function JournalDot({ color }: { color: string | undefined }) {
  if (!color) return null;
  return (
    <NotebookPen
      className="h-2.5 w-2.5 shrink-0 sm:h-3.5 sm:w-3.5"
      style={{ color: COLORS[color.split('-')[0]] ?? '#a3e635' }}
      role="img"
      aria-label="Has a journal note"
    />
  );
}
