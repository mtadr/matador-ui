'use client';

import { useState } from 'react';
import { ChevronDown, ChevronRight } from 'lucide-react';

const colorOf = (value: unknown): string => {
  if (typeof value === 'string') return 'text-primary';
  if (typeof value === 'number') return 'text-accent-amber';
  if (typeof value === 'boolean') return 'text-accent-purple';
  return 'text-card-sub';
};

function Node({ name, value, last }: { name: string | null; value: unknown; last: boolean }) {
  const [open, setOpen] = useState(true);
  const label = name === null ? null : <><span className="text-accent-blue">&quot;{name}&quot;</span>: </>;
  const comma = last ? '' : ',';
  if (value === null || typeof value !== 'object') {
    return <div className="pl-4">{label}<span className={colorOf(value)}>{JSON.stringify(value)}</span>{comma}</div>;
  }
  const list = Array.isArray(value);
  const entries = Object.entries(value);
  const [start, end] = list ? ['[', ']'] : ['{', '}'];
  const Arrow = open ? ChevronDown : ChevronRight;
  return (
    <div>
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="flex w-full items-start text-left hover:text-foreground">
        <Arrow className="mr-1 mt-[3px] h-3 w-3 shrink-0 text-card-sub" aria-hidden="true" />
        <span>{label}{start}{!open && <span className="text-card-sub"> {entries.length} {entries.length === 1 ? 'item' : 'items'} {end}{comma}</span>}</span>
      </button>
      {open && (
        <>
          <div className="pl-3">{entries.map(([key, child], i) => <Node key={key} name={list ? null : key} value={child} last={i === entries.length - 1} />)}</div>
          <div className="pl-4">{end}{comma}</div>
        </>
      )}
    </div>
  );
}

/** Any JSON value as a colored tree. Click a line with an arrow to fold it. */
export function JsonView({ value }: { value: unknown }) {
  return <div className="break-all pr-8 font-mono text-[11.5px] leading-relaxed text-[#a9b2bc]"><Node name={null} value={value} last /></div>;
}
