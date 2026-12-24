'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';

type Overflow = { left: boolean; right: boolean };

/** Which sides of a horizontal scroller still hide content. */
function readOverflow(el: HTMLElement): Overflow {
  const max = el.scrollWidth - el.clientWidth;
  return { left: el.scrollLeft > 1, right: el.scrollLeft < max - 1 };
}

function EdgeFade({ side, visible }: { side: 'left' | 'right'; visible: boolean }) {
  const position = side === 'left' ? 'left-0 bg-gradient-to-r' : 'right-0 bg-gradient-to-l';
  return (
    <div
      aria-hidden
      className={`pointer-events-none absolute inset-y-0 w-12 ${position} from-background to-transparent transition-opacity duration-300 ${visible ? 'opacity-100' : 'opacity-0'}`}
    />
  );
}

const PEEK_PX = 40;
const PEEK_BACK_MS = 450;

/** Slide the row a little and back, once, so it reads as scrollable. */
function peek(el: HTMLElement): number | undefined {
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return undefined;
  el.scrollTo({ left: PEEK_PX, behavior: 'smooth' });
  return window.setTimeout(() => el.scrollTo({ left: 0, behavior: 'smooth' }), PEEK_BACK_MS);
}

export const KPI_ROW_GRID =
  'grid grid-cols-2 gap-2 sm:grid-cols-none sm:grid-flow-col sm:auto-cols-[minmax(9rem,1fr)]';

/**
 * A tile caption, without its size: up to two lines in a phone's half-width
 * tile, one truncated line in the strip from sm up.
 */
export const KPI_CAPTION = 'leading-snug mt-0.5 max-sm:line-clamp-2 sm:truncate';

/**
 * A row of KPI tiles that scrolls sideways when it doesn't fit. There is
 * no scrollbar: a fade marks each side that still has tiles, and the row
 * peeks sideways once the first time it overflows. With KPI_ROW_GRID it
 * wraps below sm and never overflows, so the fades and the peek stay off.
 */
export function KpiScrollRow({ className, children }: { className: string; children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [overflow, setOverflow] = useState<Overflow>({ left: false, right: false });
  const peeked = useRef(false);
  const peekTimer = useRef<number | undefined>(undefined);
  const update = useCallback(() => {
    if (!ref.current) return;
    const next = readOverflow(ref.current);
    // Same object when nothing moved, so the every-render effect can't loop.
    setOverflow(prev => (prev.left === next.left && prev.right === next.right ? prev : next));
  }, []);

  // Tiles change width as data loads, which the observer below can't see.
  useEffect(update);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    update();
    const observer = new ResizeObserver(update);
    observer.observe(el);
    return () => observer.disconnect();
  }, [update]);

  useEffect(() => {
    if (!overflow.right || peeked.current || !ref.current) return;
    peeked.current = true;
    peekTimer.current = peek(ref.current);
  }, [overflow.right]);

  // Cleared only on unmount: the peek itself can flip overflow.right, and the
  // row must still slide back.
  useEffect(() => () => window.clearTimeout(peekTimer.current), []);

  return (
    <div className="relative">
      <div ref={ref} onScroll={update} className={`overflow-x-auto no-scrollbar ${className}`}>
        {children}
      </div>
      <EdgeFade side="left" visible={overflow.left} />
      <EdgeFade side="right" visible={overflow.right} />
    </div>
  );
}
