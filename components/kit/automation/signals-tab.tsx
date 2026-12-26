'use client';

import { useEffect, useState, type ReactNode } from 'react';
import { Activity, Archive, ChartNoAxesCombined, MoreHorizontal, Plus, SquareSplitVertical, Undo2, X } from 'lucide-react';
import { DocsButton } from '@/components/kit/automation/docs-button';
import { AddForm, ChoiceList, FormField, type Choice } from '@/components/kit/automation/add-form';
import { ArchivedSignals } from '@/components/kit/automation/archived-signals';
import { colorOf, dollars, signed, tone } from '@/components/kit/automation/signal-format';
import { useSample } from '@/components/kit/automation/use-sample';
import { AccountTag, EmptyState, ErrorState, LoadingRows, ModeChip, RowCard, RowSwitch, SectionHeader, StatusChip, countLabel } from '@/components/strategies/section-ui';
import { TransactionModeToggle, type TransactionMode } from '@/components/transaction-mode-toggle';
import { Button } from '@/components/ui/button';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { Input } from '@/components/ui/input';
import { SegmentedToggle, type SegmentedOption } from '@/components/ui/segmented-toggle';
import type { ArchivedSignalRow } from '@/lib/kit/archived-signals';
import { SIGNAL_STYLES, type LegMode, type LegResult, type SignalRange, type SignalWithResults } from '@/lib/kit/signals';
import { cn } from '@/lib/utils';
import { formatKpiDollars } from '@/utils/format-utils';

const RANGES: Array<SegmentedOption<SignalRange> & { stat: string }> = [
  { value: 'today', label: 'Latest day', stat: 'P&L · day' },
  { value: 'yesterday', label: 'Prior day', stat: 'P&L · prior day' },
  { value: 'mtd', label: 'M', title: 'Month to date', stat: 'P&L · month' },
  { value: '30d', label: '30D', title: 'Last 30 days', stat: 'P&L · 30D' },
  { value: '90d', label: '90D', title: 'Last 90 days', stat: 'P&L · 90D' },
  { value: 'ytd', label: 'YTD', title: 'Year to date', stat: 'P&L · YTD' },
];
const STYLE_COPY: Record<(typeof SIGNAL_STYLES)[number], Pick<Choice, 'hint' | 'icon'>> = {
  'Range breakout': { hint: 'Price leaves the range it has been in.', icon: SquareSplitVertical },
  Pullback: { hint: 'A small dip inside a bigger move.', icon: Undo2 },
  Trend: { hint: 'Price keeps going the same way.', icon: ChartNoAxesCombined },
};
const STYLE_CHOICES: Choice[] = SIGNAL_STYLES.map((s) => ({ value: s, label: s, ...STYLE_COPY[s] }));
const MODES: LegMode[] = ['paper', 'live'];
const CONFIRM_MS = 6000;

const roi = (r: LegResult) => (r.deployed ? (r.pnl / r.deployed) * 100 : 0);
const isOn = (s: SignalWithResults) => MODES.some((m) => s.legs[m]?.enabled);

function Stat({ label, className, children }: { label: string; className?: string; children: ReactNode }) {
  return (
    <div className={cn('flex min-w-0 flex-col gap-[3px]', className)}>
      <dt className="text-[11px] font-semibold text-card-sub">{label}</dt>
      <dd className="m-0 flex min-w-0 flex-col gap-1 font-mono">{children}</dd>
    </div>
  );
}

function Results({ signal, lens, stat }: { signal: SignalWithResults; lens: TransactionMode; stat: string }) {
  const legs = MODES.flatMap((mode) => {
    const result = signal.results[mode];
    return result && (lens === 'all' || lens === mode) ? [{ mode, result }] : [];
  });
  const cells = (value: (r: LegResult) => string, sub: (r: LegResult) => string, color?: (r: LegResult) => string) => legs.map(({ mode, result }) => (
    <span key={mode} className="flex min-w-0 flex-col">
      <span className={cn('truncate text-sm font-semibold', color?.(result))}>
        {legs.length > 1 && <span className={cn('mr-1 text-micro', mode === 'live' ? 'text-primary' : 'text-accent-blue')}>{mode === 'live' ? 'L' : 'P'}</span>}
        {value(result)}
      </span>
      <span className="truncate text-[11px] text-card-sub">{sub(result)}</span>
    </span>
  ));
  return (
    <dl className={cn('m-0 grid w-full grid-cols-3 gap-3 sm:w-[360px] sm:flex-none sm:grid-cols-[3rem_repeat(3,minmax(0,1fr))]', !isOn(signal) && 'opacity-60')}>
      <Stat label="Signals" className="hidden sm:flex"><span className="text-sm font-medium">{legs.reduce((n, l) => n + l.result.signals, 0) || '—'}</span></Stat>
      <Stat label="Trades">{cells((r) => `${r.closed} closed`, (r) => `${r.wins} won`)}</Stat>
      <Stat label={stat}>{cells((r) => dollars(r.pnl), () => 'closed trades', (r) => tone(r.pnl))}</Stat>
      <Stat label="ROI">{cells((r) => signed(roi(r), `${Math.abs(roi(r)).toFixed(1)}%`), (r) => `on ${formatKpiDollars(r.deployed)}`, (r) => tone(r.pnl))}</Stat>
    </dl>
  );
}

/** One side's switch. Turning live on takes a second click, as it would with real money. */
function LegSwitch({ signal, mode, onSwitch }: { signal: SignalWithResults; mode: LegMode; onSwitch: (enabled: boolean) => void }) {
  const leg = signal.legs[mode];
  const [armed, setArmed] = useState(false);
  useEffect(() => {
    if (!armed) return;
    const timer = setTimeout(() => setArmed(false), CONFIRM_MS);
    return () => clearTimeout(timer);
  }, [armed]);
  const toggle = () => {
    if (mode === 'live' && !leg?.enabled && !armed) return setArmed(true);
    setArmed(false);
    onSwitch(!leg?.enabled);
  };
  return (
    <span className="flex w-fit items-center sm:h-9">
      <span className={cn('min-w-[42px] whitespace-nowrap text-[11px] font-bold tracking-[0.07em]', armed ? 'text-accent-amber' : !leg?.enabled ? 'text-card-sub' : mode === 'live' ? 'text-primary' : 'text-accent-blue')}>
        {armed ? 'CONFIRM LIVE' : mode.toUpperCase()}
      </span>
      <RowSwitch checked={leg?.enabled === true} onCheckedChange={toggle} disabled={!leg} label={`${signal.name} ${mode}`} />
      {leg && <AccountTag account={leg.account} color={colorOf(leg.account)} dim={!leg.enabled} />}
    </span>
  );
}

/** Archiving takes a second click. Nothing is deleted. */
function SignalMenu({ name, onArchive }: { name: string; onArchive: () => void }) {
  const [armed, setArmed] = useState(false);
  const pick = (event: Event) => {
    if (armed) return onArchive();
    event.preventDefault();
    setArmed(true);
  };
  return (
    <DropdownMenu onOpenChange={(open) => !open && setArmed(false)}>
      <DropdownMenuTrigger asChild>
        <button type="button" aria-label={`More actions for ${name}`} className="absolute right-1 top-1 inline-flex h-11 w-11 items-center justify-center rounded-xl text-muted-foreground hover:bg-hover hover:text-foreground sm:static"><MoreHorizontal className="h-4 w-4" /></button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="min-w-[200px]">
        <DropdownMenuItem onSelect={pick} className="text-destructive focus:text-destructive"><Archive />{armed ? 'Confirm: turn off and archive' : 'Archive'}</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function SignalCard({ signal, lens, stat, onSwitch, onArchive }: { signal: SignalWithResults; lens: TransactionMode; stat: string; onSwitch: (mode: LegMode, enabled: boolean) => void; onArchive: () => void }) {
  const on = isOn(signal);
  const modes = MODES.filter((m) => signal.legs[m]?.enabled);
  return (
    <RowCard className="relative flex flex-wrap items-center gap-x-7 gap-y-3 px-[18px] py-3">
      <div className="flex min-w-0 flex-[1_1_340px] flex-col gap-2">
        <div className="flex flex-wrap items-center gap-2 max-sm:pr-9">
          <h3 className={cn('text-[15px] font-semibold', on ? 'text-foreground' : 'text-card-sub')}>{signal.name}</h3>
          {on && <ModeChip mode={modes.length === 2 ? 'both' : modes[0]} />}
          <StatusChip tone="neutral">{on && <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-primary" />}{on ? 'Running' : 'Off'}</StatusChip>
        </div>
        <p className="flex flex-wrap items-center gap-x-1.5 text-[12.5px] text-muted-foreground">
          <span>{signal.style}</span><span aria-hidden="true">·</span><span><span className="font-mono text-xs">{signal.bars}m</span> bars</span>
          <span aria-hidden="true">·</span><span className="font-mono text-xs">{signal.symbols.join(' ')}</span>
        </p>
      </div>
      <Results signal={signal} lens={lens} stat={stat} />
      <div className="flex flex-col lg:min-w-60" role="group" aria-label={`Where ${signal.name} trades`}>
        {MODES.map((mode) => <LegSwitch key={mode} mode={mode} signal={signal} onSwitch={(enabled) => onSwitch(mode, enabled)} />)}
      </div>
      <SignalMenu name={signal.name} onArchive={onArchive} />
    </RowCard>
  );
}

function Totals({ signals, lens }: { signals: SignalWithResults[]; lens: TransactionMode }) {
  return MODES.filter((m) => lens === 'all' || lens === m).map((mode) => {
    const pnl = signals.reduce((sum, s) => sum + (s.results[mode]?.pnl ?? 0), 0);
    return <span key={mode} className="inline-flex items-center gap-1.5"><ModeChip mode={mode} /><span className={cn('font-mono font-semibold', tone(pnl))}>{dollars(pnl)}</span></span>;
  });
}

export function SignalsTab() {
  const [range, setRange] = useState<SignalRange>('mtd');
  const [lens, setLens] = useState<TransactionMode>('all');
  const [adding, setAdding] = useState(false);
  const { data, error, load, send } = useSample<{ signals: SignalWithResults[]; archived: ArchivedSignalRow[] }>(`signals?range=${range}`);
  if (error) return <ErrorState title="Signals did not load" message={error} onRetry={load} />;
  if (!data) return <LoadingRows />;
  const { signals, archived } = data;
  const on = signals.filter(isOn).length;
  const shown = signals.filter((s) => lens === 'all' || s.legs[lens]);
  return (
    <section aria-label="Signals" className="space-y-5">
      <SectionHeader
        title="Signals"
        count={countLabel(on, signals.length - on)}
        description="Sample signals that send their own trades: on paper, live, or both."
        notes={<Totals signals={signals} lens={lens} />}
        actions={(
          <>
            <div className="mr-2 flex max-w-full flex-wrap items-center gap-1.5 sm:gap-2">
              <SegmentedToggle ariaLabel="Range" options={RANGES} value={range} onChange={setRange} />
              <TransactionModeToggle value={lens} onChange={setLens} />
            </div>
            <DocsButton section="signals" />
            <Button size="sm" variant={adding ? 'secondary' : 'default'} onClick={() => setAdding(!adding)}>{adding ? <X /> : <Plus />}{adding ? 'Cancel' : 'New signal'}</Button>
          </>
        )}
      />
      {adding && (
        <AddForm action="Create signal" note="It starts on paper. A new sample signal shows here but sends no trades." onClose={() => setAdding(false)} onSave={(fields) => send('POST', 'signals', fields, `${fields.name} is on`)}>
          <FormField label="Name" htmlFor="signal-name"><Input id="signal-name" name="name" placeholder="e.g. Morning SPY" /></FormField>
          <FormField label="Looks for" htmlFor="signal-style"><ChoiceList id="signal-style" name="style" choices={STYLE_CHOICES} /></FormField>
          <FormField label="Symbols" htmlFor="signal-symbols"><Input id="signal-symbols" name="symbols" placeholder="SPY QQQ" /></FormField>
        </AddForm>
      )}
      {shown.length === 0 ? <EmptyState icon={<Activity className="h-8 w-8" />} title="No signals here" body="Pick All to see every signal." /> : (
        <div className="space-y-1.5">
          {shown.map((s) => (
            <SignalCard key={s.id} signal={s} lens={lens} stat={RANGES.find((r) => r.value === range)!.stat} onSwitch={(mode, enabled) => void send('PATCH', `signals/${s.id}`, { mode, enabled }, `${s.name} ${mode} ${enabled ? 'on' : 'off'}`)} onArchive={() => void send('POST', `signals/${s.id}/archive`, undefined, `${s.name} archived`)} />
          ))}
        </div>
      )}
      <ArchivedSignals signals={archived} lens={lens} onRestore={(s) => send('POST', `signals/${s.id}/restore`, undefined, `${s.name} is back, switched off`)} />
    </section>
  );
}
