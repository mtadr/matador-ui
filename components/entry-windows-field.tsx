'use client';

import React from 'react';
import { EffectiveCloseNotice } from '@/components/effective-close-notice';
import {
  ENTRY_BLOCKS,
  blockedRanges,
  customWindows,
  hasWindow,
  mergeWindows,
  overlappingPairs,
  rangesLabel,
  toggleFormWindow,
  windowLabel,
  type EntryWindow,
  type WindowEndPolicy,
} from '@/lib/entryWindows';

function WindowChip({ window, on, onToggle }: { window: EntryWindow; on: boolean; onToggle: () => void }) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={on}
      onClick={onToggle}
      className={`inline-flex items-center gap-1.5 h-6 px-2 rounded-md text-[12px] font-mono font-medium tabular-nums transition-colors ${
        on
          ? 'bg-[rgba(62,215,140,0.12)] text-primary'
          : 'text-muted-foreground hover:text-foreground hover:bg-hover'
      }`}
    >
      <span
        aria-hidden="true"
        className={`w-1.5 h-1.5 rounded-full shrink-0 transition-colors ${
          on ? 'bg-primary' : 'bg-muted-foreground/30'
        }`}
      />
      {windowLabel(window)}
    </button>
  );
}

function ChipTray({
  label,
  windows,
  value,
  onToggle,
}: {
  label: string;
  windows: readonly EntryWindow[];
  value: readonly EntryWindow[];
  onToggle: (w: EntryWindow) => void;
}) {
  return (
    <div role="group" aria-label={label} className="flex flex-wrap items-center gap-0.5 rounded-xl bg-background p-1">
      {windows.map((w) => (
        <WindowChip key={windowLabel(w)} window={w} on={hasWindow(value, w)} onToggle={() => onToggle(w)} />
      ))}
    </div>
  );
}

/** What the selected windows add up to: where entries pass and where they are skipped. */
function Coverage({ value }: { value: readonly EntryWindow[] }) {
  if (value.length === 0) {
    return (
      <p className="text-[11px] leading-snug text-muted-foreground -mt-1">
        No window selected — entries are not restricted by time.
      </p>
    );
  }
  const overlaps = overlappingPairs(value);
  if (overlaps.length > 0) {
    return (
      <p role="alert" className="text-[11px] leading-snug text-destructive -mt-1">
        {overlaps.map(([a, b]) => `${windowLabel(a)} overlaps ${windowLabel(b)}`).join('; ')}. Turn one off to save.
      </p>
    );
  }
  const blocked = blockedRanges(value);
  const allOn = ENTRY_BLOCKS.every((b) => hasWindow(value, b)) && blocked.length === 0;
  const ranges = rangesLabel(mergeWindows(value));
  return (
    <div className="space-y-0.5 -mt-1">
      <p className="text-meta font-mono leading-snug text-primary">
        {allOn ? `Active all day · ${ranges} ET` : `Active ${ranges} ET`}
      </p>
      {blocked.length > 0 && (
        <p className="text-meta font-mono leading-snug text-accent-amber">
          Entries blocked {rangesLabel(blocked)} ET
        </p>
      )}
    </div>
  );
}

export function EntryWindowsField({
  value,
  loaded,
  endPolicy,
  onChange,
}: {
  value: EntryWindow[];
  /** The windows the form opened with. */
  loaded: EntryWindow[];
  endPolicy: WindowEndPolicy;
  onChange: (windows: EntryWindow[]) => void;
}) {
  const customs = customWindows(loaded);
  const toggle = (w: EntryWindow) => onChange(toggleFormWindow(value, w, endPolicy, loaded));

  return (
    <>
      <p className="text-[11px] leading-snug text-muted-foreground -mt-1">
        Restrict when this strategy can <strong className="font-semibold text-foreground">enter</strong> new
        positions. Close signals always execute, regardless of windows. Tap one or more blocks — pick all six
        for all-day, or pick just <em>Open</em> and <em>Close</em> for open/close only.
      </p>

      <ChipTray label="Preset windows" windows={ENTRY_BLOCKS} value={value} onToggle={toggle} />

      {customs.length > 0 && (
        <div className="space-y-1">
          <p className="text-[11px] leading-snug text-muted-foreground">Custom windows on this strategy</p>
          <ChipTray label="Custom windows" windows={customs} value={value} onToggle={toggle} />
        </div>
      )}

      <Coverage value={value} />

      <EffectiveCloseNotice />
    </>
  );
}
