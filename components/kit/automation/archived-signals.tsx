'use client';

import { useState, type ReactNode } from 'react';
import { ArchiveRestore, ChevronDown, FlaskConical, GitBranch, Hand, Hourglass, MoveHorizontal, type LucideIcon } from 'lucide-react';
import { colorOf, dollars, tone } from '@/components/kit/automation/signal-format';
import { AccountTag, CountChip, ModeChip, RowCard, StatusChip } from '@/components/strategies/section-ui';
import type { TransactionMode } from '@/components/transaction-mode-toggle';
import { Button } from '@/components/ui/button';
import type { ArchivedSignalRow, LegRecord, RetireKind, RetireReason } from '@/lib/kit/archived-signals';
import type { LegMode } from '@/lib/kit/signals';
import { cn } from '@/lib/utils';

const REASONS: Record<RetireKind, { icon: LucideIcon; tile: string }> = {
  newer: { icon: GitBranch, tile: 'bg-[rgba(96,165,250,0.14)] text-accent-blue' },
  forward: { icon: FlaskConical, tile: 'bg-[rgba(251,113,133,0.14)] text-destructive' },
  costs: { icon: MoveHorizontal, tile: 'bg-[rgba(234,179,8,0.14)] text-accent-amber' },
  quiet: { icon: Hourglass, tile: 'bg-white/[0.06] text-muted-foreground' },
  manual: { icon: Hand, tile: 'bg-white/[0.06] text-muted-foreground' },
};
const MODES: LegMode[] = ['paper', 'live'];

const day = (iso: string) => new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'America/New_York' });

function Reason({ reason }: { reason: RetireReason }) {
  const { icon: Icon, tile } = REASONS[reason.kind];
  return (
    <div className="flex gap-3 rounded-xl bg-white/[0.025] p-3">
      <span aria-hidden="true" className={cn('flex h-8 w-8 shrink-0 items-center justify-center rounded-lg', tile)}><Icon className="h-4 w-4" /></span>
      <div className="min-w-0 space-y-1 text-[12.5px]">
        <p className="font-semibold text-foreground">{reason.label}</p>
        <p className="text-muted-foreground">{reason.detail}</p>
        {reason.compare && (
          <p className="flex flex-wrap gap-x-4 gap-y-1 pt-0.5 text-xs text-card-sub">
            {reason.compare.map((c) => <span key={c.label}>{c.label} <span className={cn('font-mono font-semibold', c.good ? 'text-primary' : 'text-destructive')}>{c.value}</span></span>)}
          </p>
        )}
      </div>
    </div>
  );
}

function Stat({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col gap-[3px]">
      <dt className="text-[11px] font-semibold text-card-sub">{label}</dt>
      <dd className="m-0 flex min-w-0 flex-col gap-1 font-mono text-[13px] sm:text-sm">{children}</dd>
    </div>
  );
}

/** What the signal did while it ran. Paper and live are never added up. */
function Record({ signal, lens }: { signal: ArchivedSignalRow; lens: TransactionMode }) {
  const legs = MODES.flatMap((mode) => {
    const record = signal.record[mode];
    return record && (lens === 'all' || lens === mode) ? [{ mode, record }] : [];
  });
  const mark = (mode: LegMode) => (legs.length > 1 ? `${mode === 'live' ? 'L' : 'P'} ` : '');
  const won = (r: LegRecord) => (r.closed ? `${Math.round((r.wins / r.closed) * 100)}% won` : 'no trades');
  return (
    <dl aria-label={`Record of ${signal.name}`} className="m-0 grid w-full grid-cols-3 gap-3 sm:w-[340px] sm:flex-none">
      <Stat label="Ran"><span className="truncate font-medium text-muted-foreground">{day(signal.ranFromAt)}</span><span className="truncate text-[11px] text-card-sub">to {day(signal.archivedAt)}</span></Stat>
      <Stat label="Trades">{legs.map(({ mode, record }) => <span key={mode} className="flex min-w-0 flex-col"><span className="truncate font-medium">{mark(mode)}{record.closed} closed</span><span className="truncate text-[11px] text-card-sub">{won(record)}</span></span>)}</Stat>
      <Stat label="P&L · all time">{legs.map(({ mode, record }) => <span key={mode} className={cn('truncate font-semibold', tone(record.pnl))}>{mark(mode)}{dollars(record.pnl)}</span>)}</Stat>
    </dl>
  );
}

function ArchivedRow({ signal, lens, onRestore }: { signal: ArchivedSignalRow; lens: TransactionMode; onRestore: () => Promise<boolean> }) {
  const [busy, setBusy] = useState(false);
  const modes = MODES.filter((m) => signal.legs[m]);
  const restore = async () => {
    setBusy(true);
    if (!(await onRestore())) setBusy(false);
  };
  return (
    <li>
      <RowCard className="space-y-3 px-[18px] py-3.5">
        <div className="flex flex-wrap items-center gap-x-7 gap-y-3">
          <div className="flex min-w-0 flex-[1_1_320px] flex-col gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-[15px] font-semibold text-muted-foreground">{signal.name}</h3>
              <ModeChip mode={modes.length === 2 ? 'both' : modes[0]} dim />
              <StatusChip tone="neutral">Archived {day(signal.archivedAt)}</StatusChip>
            </div>
            <p className="flex flex-wrap items-center gap-x-1.5 text-[12.5px] text-muted-foreground">
              <span>{signal.style}</span><span aria-hidden="true">·</span><span><span className="font-mono text-xs">{signal.bars}m</span> bars</span>
              <span aria-hidden="true">·</span><span className="font-mono text-xs">{signal.symbols.join(' ')}</span>
              {modes.map((m) => <AccountTag key={m} account={signal.legs[m]!.account} color={colorOf(signal.legs[m]!.account)} dim />)}
            </p>
          </div>
          <Record signal={signal} lens={lens} />
          <Button variant="secondary" size="sm" disabled={busy} onClick={() => void restore()} aria-label={`Restore ${signal.name}`} className="max-sm:w-full"><ArchiveRestore />Restore</Button>
        </div>
        <Reason reason={signal.reason} />
      </RowCard>
    </li>
  );
}

/** The Signals tab's Archived group: what was retired, why, and a way back. */
export function ArchivedSignals({ signals, lens, onRestore }: { signals: ArchivedSignalRow[]; lens: TransactionMode; onRestore: (signal: ArchivedSignalRow) => Promise<boolean> }) {
  const [open, setOpen] = useState(true);
  const shown = signals.filter((s) => lens === 'all' || s.legs[lens]);
  if (signals.length === 0) return null;
  return (
    <section aria-label="Archived signals" className="space-y-3">
      <button
        type="button"
        aria-expanded={open}
        aria-controls="archived-signals-list"
        onClick={() => setOpen(!open)}
        className="-mx-1 flex min-h-11 items-center gap-2 rounded-xl px-2 text-[11.5px] font-bold uppercase tracking-[0.08em] text-card-sub hover:text-foreground"
      >
        <ChevronDown className={cn('h-4 w-4 transition-transform', !open && '-rotate-90')} aria-hidden="true" />
        Archived
        <CountChip>{shown.length}</CountChip>
      </button>
      <div id="archived-signals-list" hidden={!open}>
        {shown.length === 0 ? <p className="rounded-2xl bg-panel p-5 text-[13px] text-muted-foreground">No archived signal traded {lens}. Pick All to see every one.</p> : (
          <ul className="space-y-1.5">{shown.map((s) => <ArchivedRow key={s.id} signal={s} lens={lens} onRestore={() => onRestore(s)} />)}</ul>
        )}
      </div>
    </section>
  );
}
