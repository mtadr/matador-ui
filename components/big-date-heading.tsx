"use client";

import React from 'react';
import { format } from 'date-fns';
import { cn } from '@/lib/utils';

export function BigDateHeading({
  dateKey,
  aside,
  className,
}: {
  /** The day shown, `YYYY-MM-DD`. */
  dateKey: string;
  /** A small note beside the date — the Activity page's "Last session" chip. */
  aside?: React.ReactNode;
  className?: string;
}) {
  // Noon local: the key names a calendar day, and noon is a day away from
  // either midnight whatever the zone.
  const d = new Date(`${dateKey}T12:00:00`);
  const valid = !Number.isNaN(d.getTime());
  const dayOfWeek = valid ? format(d, 'EEE').toUpperCase() : '';
  const day = valid ? format(d, 'd') : '';
  const month = valid ? format(d, 'MMMM').toUpperCase() : '';
  const monthShort = valid ? format(d, 'MMM').toUpperCase() : '';
  const year = valid ? format(d, 'yyyy') : '';

  return (
    <div className={cn('min-w-0', className)}>
      {/* The row wraps, so on a phone the aside drops under the date instead
          of running into the nav buttons beside the heading. */}
      <div className="flex min-w-0 flex-wrap items-center gap-x-2.5 gap-y-1">
        <h1 className="whitespace-nowrap text-[23px] leading-tight tracking-[-0.03em] sm:text-[27px] lg:text-[34px]">
          <span className="font-light text-card-sub">{dayOfWeek} </span>
          <span className="font-extrabold text-foreground">{day}</span>
          <span className="hidden font-extrabold text-foreground sm:inline"> {month}</span>
          <span className="font-extrabold text-foreground sm:hidden" aria-hidden="true"> {monthShort}</span>
          <span className="font-light text-card-sub"> {year}</span>
        </h1>
        {aside}
      </div>
    </div>
  );
}
