'use client';

import React from 'react';
import { useSessionToday, type SessionToday } from '@/hooks/useSessionToday';

function noticeText(today: SessionToday): string | null {
  const name = today.holiday?.name;
  if (today.status === 'early-close') {
    return `Today's effective close: ${today.closeTime} ET${name ? ` (${name})` : ''}. `
      + 'Windows stop admitting entries at the bell; a hard-close window ending later fires 2 min before it.';
  }
  if (today.status === 'holiday') {
    return `Market closed today${name ? ` (${name})` : ''} — no window opens or closes.`;
  }
  return null;
}

/**
 * One line under the open-windows picker when today's session is not a
 * regular 09:30–16:00 day. Silent while loading and on a regular day or a
 * weekend; a calendar fetch failure is said out loud rather than hidden.
 */
export function EffectiveCloseNotice() {
  const { today, isLoading, error } = useSessionToday();
  if (isLoading) return null;
  if (error) {
    return (
      <p className="text-[11px] leading-snug text-muted-foreground -mt-1">
        Couldn&apos;t load today&apos;s market calendar — half-day closes still apply.
      </p>
    );
  }
  const text = today ? noticeText(today) : null;
  if (!text) return null;
  return (
    <p role="status" className="text-meta font-mono leading-snug text-accent-amber -mt-1">
      {text}
    </p>
  );
}
