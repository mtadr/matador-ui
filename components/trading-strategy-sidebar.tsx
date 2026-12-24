"use client"

import React, { useState } from 'react';
import { Sidebar, SidebarHeader, SidebarContent, SidebarGroup, SidebarGroupContent } from '@/components/ui/sidebar';
import { X, Minus, Plus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Slider } from '@/components/ui/slider';
import { useStrategyTriggerOptions } from '@/hooks/useStrategyTriggerOptions';
import { StrategyAccountPicker } from '@/components/strategy-account-picker';
import { EntryWindowsField } from '@/components/entry-windows-field';
import { WindowEndNote } from '@/components/window-end-note';
import {
  applyWindowEndPolicy,
  overlappingPairs,
  windowEndPolicy,
  type WindowEndPolicy,
} from '@/lib/entryWindows';
import {
  clampStep,
  dollarSizingAllowed as dollarSizingAllowedFor,
  expiryHint,
  isVerticalForm,
  positiveOrNull,
  strategyFormState,
  strategyFormValues,
  typedStep,
  type EntryGroup,
  type FormStrategy,
  type StrategyFormValues,
} from '@/lib/strategyForm';
import { cn } from '@/lib/utils';
import { MIN_EXPIRATION_DAYS } from '@/lib/zeroDte';

// Trail presets: ATR multiples ratchet with the underlying's 14-bar range,
// percent trails ratchet a fixed distance off the peak mark.
const TRAIL_OPTIONS: { value: string; label: string; trail: { mode: 'atr' | 'pct'; distance: number } | null }[] = [
  { value: 'none', label: 'Off', trail: null },
  { value: 'atr:1.5', label: '1.5× ATR', trail: { mode: 'atr', distance: 1.5 } },
  { value: 'atr:2', label: '2× ATR', trail: { mode: 'atr', distance: 2 } },
  { value: 'atr:3', label: '3× ATR', trail: { mode: 'atr', distance: 3 } },
  { value: 'pct:10', label: '10%', trail: { mode: 'pct', distance: 10 } },
  { value: 'pct:20', label: '20%', trail: { mode: 'pct', distance: 20 } },
  { value: 'pct:30', label: '30%', trail: { mode: 'pct', distance: 30 } },
];
const trailKey = (t: { mode: string; distance: number } | null | undefined) => (t ? `${t.mode}:${t.distance}` : 'none');
// A trail set through the API can be any distance; show it as its own option
// so the control never reads as "nothing selected".
function trailOptionsFor(current: { mode: 'atr' | 'pct'; distance: number } | null | undefined) {
  if (!current || TRAIL_OPTIONS.some((o) => o.value === trailKey(current))) return TRAIL_OPTIONS;
  const label = current.mode === 'atr' ? `${current.distance}× ATR` : `${current.distance}%`;
  return [...TRAIL_OPTIONS, { value: trailKey(current), label, trail: current }];
}

interface TradingStrategySidebarProps {
  strategy?: FormStrategy;
  onClose: () => void;
  onSave: (values: StrategyFormValues, opened: StrategyFormValues) => void;
  saving?: boolean;
  isMobilePage?: boolean;
}

const DELTAS = [70, 60, 50, 40, 30];

const INTERVALS = [5, 7, 10, 15, 60, 180, 1440];
const fmtInterval = (n: number) => (n < 60 ? `${n}m` : `${n / 60}hr`);

const DELTA_HINTS: Record<number, string> = {
  70: 'Deep ITM',
  60: 'ITM',
  50: 'ATM',
  40: 'OTM',
  30: 'Deep OTM',
};
const DISCOUNT_TIMEOUTS = [5, 10, 15, 30];
/** Far enough for two-year LEAPS; the selector takes the closest listed
 * expiration at or beyond this many days. */
const MAX_EXPIRATION_DAYS = 900;
const WINDOW_END_OPTIONS: { value: WindowEndPolicy; label: string }[] = [
  { value: 'soft', label: 'Soft' },
  { value: 'hard', label: 'Hard' },
];
// Only a strategy that was loaded with a mix gets the third option: the form can keep a mix, not build one.
const WINDOW_END_OPTIONS_WITH_MIX = [...WINDOW_END_OPTIONS, { value: 'mixed', label: 'Mixed' }];
const PRICE_OPTIONS = [
  { value: 'market', label: 'Mkt' },
  { value: 'bid', label: 'Bid' },
  { value: 'midpoint', label: 'Mid' },
  { value: 'ask', label: 'Ask' },
];

/** Shared compact-cell styling for the scale-in group cards (fills its column). */
const GROUP_CELL_CLS =
  'h-7 w-full rounded-lg bg-hover px-1 text-center text-[12px] font-mono tabular-nums placeholder:text-muted-foreground/40 focus:outline-none focus:ring-1 focus:ring-ring [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none';

/** Parse a numeric cell: blank → undefined (= inherit the strategy default). */
function cellNum(v: string): number | undefined {
  if (v.trim() === '') return undefined;
  const n = Number(v);
  return Number.isNaN(n) ? undefined : n;
}

/** A tiny stacked label + control used inside the scale-in group cards. A div
 * (not a label) so wrapping a click-to-cycle button doesn't double-fire. */
function MiniField({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col gap-0.5">
      <span className="text-micro font-medium uppercase tracking-wide text-card-sub">{label}</span>
      {children}
    </div>
  );
}

/** A small uppercase section heading with consistent spacing for its fields. */
function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="space-y-3">
      <div className="text-[11px] font-semibold uppercase tracking-wider text-card-sub">
        {title}
      </div>
      {children}
    </section>
  );
}

/** Label row (with optional right-aligned action) + control + optional hint. */
function Field({
  label,
  action,
  hint,
  children,
}: {
  label: string;
  action?: React.ReactNode;
  hint?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between gap-2 min-h-[18px]">
        <Label className="text-xs font-medium text-foreground/90 whitespace-nowrap">{label}</Label>
        {action}
      </div>
      {children}
      {hint && <p className="text-micro leading-tight text-muted-foreground">{hint}</p>}
    </div>
  );
}

/** iOS-style segmented control: a track with an active pill. */
function Segmented({
  options,
  value,
  onChange,
  ariaLabel,
}: {
  options: { value: string; label: string }[];
  value: string;
  onChange: (value: string) => void;
  ariaLabel?: string;
}) {
  return (
    <div className="flex gap-1 rounded-xl bg-background p-1" role="group" aria-label={ariaLabel}>
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          onClick={() => onChange(o.value)}
          className={`flex-1 h-8 rounded-[10px] px-2 text-xs font-semibold transition-colors ${
            value === o.value
              ? 'bg-primary text-primary-foreground'
              : 'text-muted-foreground hover:text-foreground'
          }`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

function Stepper({
  value,
  onChange,
  min = 1,
  max,
  ariaLabel,
}: {
  value: number;
  onChange: (v: number) => void;
  min?: number;
  max?: number;
  ariaLabel: string;
}) {
  // The box's text while it holds no number; null shows the value.
  const [draft, setDraft] = useState<string | null>(null);
  const step = (v: number) => {
    setDraft(null);
    onChange(clampStep(v, min, max));
  };
  const type = (text: string) => {
    const next = typedStep(text, min, max);
    if (next === null) setDraft(text);
    else step(next);
  };
  return (
    <div className="flex h-9 items-stretch rounded-xl bg-hover">
      <button
        type="button"
        onClick={() => step(value - 1)}
        disabled={value <= min}
        aria-label={`Decrease ${ariaLabel}`}
        className="flex w-9 shrink-0 items-center justify-center rounded-l-xl text-muted-foreground transition-colors hover:text-foreground disabled:opacity-30"
      >
        <Minus className="h-4 w-4" />
      </button>
      <input
        type="number"
        inputMode="numeric"
        value={draft ?? value}
        onChange={(e) => type(e.target.value)}
        onBlur={() => setDraft(null)}
        aria-label={ariaLabel}
        className="w-full min-w-0 bg-transparent text-center text-sm font-mono tabular-nums focus:outline-none focus:ring-1 focus:ring-ring [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
      />
      <button
        type="button"
        onClick={() => step(value + 1)}
        disabled={max != null && value >= max}
        aria-label={`Increase ${ariaLabel}`}
        className="flex w-9 shrink-0 items-center justify-center rounded-r-xl text-muted-foreground transition-colors hover:text-foreground disabled:opacity-30"
      >
        <Plus className="h-4 w-4" />
      </button>
    </div>
  );
}

/** A 0–50% slider with a live readout and optional hint; grays out when disabled. */
function PercentSlider({
  label,
  value,
  onChange,
  disabled,
  note,
}: {
  label: string;
  value: number;
  onChange: (v: number) => void;
  disabled?: boolean;
  note?: React.ReactNode;
}) {
  return (
    <Field
      label={label}
      action={
        <span
          className={`text-xs font-mono font-semibold ${
            disabled
              ? 'text-muted-foreground/40'
              : value > 50
                ? 'text-destructive'
                : value > 0
                  ? 'text-primary'
                  : 'text-muted-foreground'
          }`}
        >
          {disabled ? '—' : `${value}%`}
        </span>
      }
      hint={note}
    >
      <div className={`flex items-center h-8 px-1 ${disabled ? 'opacity-40' : ''}`}>
        <Slider
          value={[value]}
          onValueChange={([v]) => onChange(v)}
          min={0}
          max={50}
          step={0.5}
          disabled={disabled}
          aria-label={label}
        />
      </div>
    </Field>
  );
}

export function TradingStrategySidebar({ strategy, onClose, onSave, saving = false, isMobilePage = false }: TradingStrategySidebarProps) {
  const { channels, accounts, isLoading: optionsLoading, accountsError } = useStrategyTriggerOptions();
  const [customInterval, setCustomInterval] = useState('');
  // Custom intervals the user added (values not in the presets). Tracked
  // separately so they stay as toggleable chips even when deselected — seeded
  // from any saved interval that isn't a preset.
  const [customIntervals, setCustomIntervals] = useState<number[]>(
    (strategy?.intervalMatch ?? []).filter((n) => !INTERVALS.includes(n))
  );
  const [opened] = useState(() => strategyFormState(strategy));
  const [formData, setFormData] = useState(opened);
  // The windows the form opened with: what Mixed, and a window turned back on, go back to.
  const loadedWindows = opened.timeSegments;
  const isVertical = isVerticalForm(formData);
  const dollarSizingAllowed = dollarSizingAllowedFor(formData);
  const maxLossOn = dollarSizingAllowed && positiveOrNull(formData.maxLossUsd) !== null;

  // Buy discount is relative to the entry price; sell premium to the close price.
  // A market order carries no limit price, so the matching slider is disabled.
  const buyDisabled = formData.instrument === 'option' && formData.priceStrategyOpen === 'market';
  const sellDisabled = formData.priceStrategyClose === 'market';
  const openBaseLabel =
    formData.instrument === 'stock'
      ? 'the signal price'
      : `the ${formData.priceStrategyOpen === 'midpoint' ? 'mid' : formData.priceStrategyOpen} price`;
  const closeBaseLabel = `the ${formData.priceStrategyClose === 'midpoint' ? 'mid' : formData.priceStrategyClose} close price`;
  const timeoutRelevant =
    (!buyDisabled && formData.discountPercentage > 0) ||
    (!sellDisabled && formData.discountSellPercentage > 0);

  const pickWindowEndPolicy = (policy: WindowEndPolicy) =>
    setFormData((f) => ({
      ...f,
      windowEndPolicy: policy,
      timeSegments: applyWindowEndPolicy(f.timeSegments, policy, loadedWindows),
    }));

  const toggleInterval = (n: number) =>
    setFormData((f) => ({
      ...f,
      intervalMatch: f.intervalMatch.includes(n)
        ? f.intervalMatch.filter((x) => x !== n)
        : [...f.intervalMatch, n],
    }));
  const addCustomInterval = () => {
    const n = parseInt(customInterval, 10);
    if (Number.isFinite(n) && n > 0) {
      if (!INTERVALS.includes(n)) setCustomIntervals((prev) => (prev.includes(n) ? prev : [...prev, n]));
      setFormData((f) => (f.intervalMatch.includes(n) ? f : { ...f, intervalMatch: [...f.intervalMatch, n] }));
    }
    setCustomInterval('');
  };
  const removeCustomInterval = (n: number) => {
    setCustomIntervals((prev) => prev.filter((x) => x !== n));
    setFormData((f) => ({ ...f, intervalMatch: f.intervalMatch.filter((x) => x !== n) }));
  };

  // --- Scale-in entry groups -------------------------------------------------
  const updateGroup = (index: number, patch: Partial<EntryGroup>) =>
    setFormData((f) => ({
      ...f,
      entryGroups: f.entryGroups.map((g, i) => (i === index ? { ...g, ...patch } : g)),
    }));

  const addGroup = () =>
    setFormData((f) => {
      const last = f.entryGroups[f.entryGroups.length - 1];
      const nextDelay = last ? (last.delay_minutes ?? 0) + 5 : 0;
      return { ...f, entryGroups: [...f.entryGroups, { delay_minutes: nextDelay }] };
    });

  const removeGroup = (index: number) =>
    setFormData((f) => ({ ...f, entryGroups: f.entryGroups.filter((_, i) => i !== index) }));

  // Largest-remainder split of the strategy quantity across the existing groups
  // (5 over 3 → 2, 2, 1). Writes absolute per-group quantities.
  const splitQuantityEvenly = () =>
    setFormData((f) => {
      const n = f.entryGroups.length;
      if (n === 0) return f;
      const base = Math.floor(f.quantity / n);
      let remainder = f.quantity - base * n;
      const entryGroups = f.entryGroups.map((g) => {
        const extra = remainder > 0 ? 1 : 0;
        if (remainder > 0) remainder -= 1;
        return { ...g, quantity: base + extra };
      });
      return { ...f, entryGroups };
    });

  // Re-stamp delays at an even cadence (group 0 fires immediately).
  const spreadDelaysEvenly = (stepMin: number) =>
    setFormData((f) => ({
      ...f,
      entryGroups: f.entryGroups.map((g, i) => ({ ...g, delay_minutes: i * stepMin })),
    }));

  const groupTotalQty = formData.entryGroups.reduce(
    (sum, g) => sum + (g.quantity ?? formData.quantity),
    0
  );

  // The field mapping lives in lib/strategyForm.ts, where tests run it.
  const handleSubmit = () => onSave(strategyFormValues(formData), strategyFormValues(opened));

  const isFormValid = () => {
    if (!formData.name) return false;
    if (formData.symbolType !== 'all' && !formData.symbols) return false;
    if (overlappingPairs(formData.timeSegments).length > 0) return false;
    if (formData.entryMode === 'multiple' && formData.entryGroups.length === 0) return false;
    if (isVertical && !(Number(formData.spreadWidth) > 0)) return false;
    if (isVertical && formData.mode === 'live') return false;
    return true;
  };

  const formContent = (
    <div className="space-y-6" inert={saving}>
      <div className="space-y-3">
        <Field label="Name">
          <Input
            value={formData.name}
            onChange={(e) => setFormData({ ...formData, name: e.target.value })}
            placeholder="Strategy name"
            className="h-9 text-sm bg-hover"
          />
        </Field>

        <Field
          label="Trading mode"
          action={
            <span className={`text-[11px] font-medium ${formData.mode === 'live' ? 'text-primary' : 'text-card-sub'}`}>
              {formData.mode === 'paper' ? 'Simulated' : 'Real money'}
            </span>
          }
        >
          <div className="flex gap-1 rounded-xl bg-background p-1">
            <button
              type="button"
              onClick={() => setFormData({ ...formData, mode: 'paper' })}
              className={`flex-1 h-8 rounded-[10px] text-xs font-semibold transition-colors ${
                formData.mode === 'paper'
                  ? 'bg-[rgba(96,165,250,0.16)] text-accent-blue'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              Paper
            </button>
            <button
              type="button"
              onClick={() => setFormData({ ...formData, mode: 'live' })}
              className={`flex-1 h-8 rounded-[10px] text-xs font-semibold transition-colors ${
                formData.mode === 'live'
                  ? 'bg-[rgba(62,215,140,0.16)] text-primary'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              Live
            </button>
          </div>
        </Field>
      </div>

      {/* Triggers — narrow which signals this strategy fires on. Every field is
          optional; left unset it's a wildcard. Trigger filters gate ENTRIES
          only — close signals always execute. */}
      <Section title="Triggers">
        <p className="text-[11px] leading-snug text-muted-foreground -mt-1">
          Gate which <strong className="font-semibold text-foreground">entry</strong> signals this strategy
          acts on. Anything left as <em>Any</em> matches everything. Exits always pass.
        </p>

        <Field label="Symbols">
          <Segmented
            ariaLabel="Symbol scope"
            options={[
              { value: 'single', label: 'Single' },
              { value: 'multiple', label: 'Multiple' },
              { value: 'all', label: 'All' },
            ]}
            value={formData.symbolType}
            onChange={(v) => setFormData({ ...formData, symbolType: v as typeof formData.symbolType })}
          />
          {formData.symbolType !== 'all' && (
            <Input
              value={formData.symbols}
              onChange={(e) => setFormData({ ...formData, symbols: e.target.value })}
              placeholder={formData.symbolType === 'single' ? 'SPY' : 'AAPL, MSFT, GOOGL'}
              className="h-9 text-sm font-mono mt-1.5 bg-hover"
            />
          )}
        </Field>

        <Field
          label="Channels"
          hint={formData.channelCodes.length === 0 ? 'Pick at least one — it only trades these.' : 'Only trades signals from these.'}
        >
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Channels">
            {channels
              .filter((c) => c.kind !== 'account' && c.kind !== 'signal')
              .map((c) => {
                const on = formData.channelCodes.includes(c.code);
                return (
                  <button
                    key={c.code}
                    type="button"
                    aria-pressed={on}
                    onClick={() => setFormData({
                      ...formData,
                      channelCodes: on
                        ? formData.channelCodes.filter((code) => code !== c.code)
                        : [...formData.channelCodes, c.code],
                    })}
                    className={cn(
                      'h-8 rounded-[10px] px-2.5 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                      on ? 'bg-primary text-primary-foreground' : 'bg-hover text-muted-foreground hover:text-foreground',
                      !c.is_active && !on && 'opacity-60'
                    )}
                  >
                    {c.name}
                  </button>
                );
              })}
          </div>
        </Field>

        <Field label="Strategy name" hint="Comma-separated. Empty = any algo.">
          <Input
            value={formData.algo}
            onChange={(e) => setFormData({ ...formData, algo: e.target.value })}
            placeholder="SwingLong, ScalpShort"
            className="h-9 text-sm bg-hover"
          />
        </Field>

        <div className="grid grid-cols-2 gap-3">
          <Field label="Signal">
            <Segmented
              ariaLabel="Signal"
              options={[
                { value: 'any', label: 'Any' },
                { value: 'entry', label: 'Entry' },
                { value: 'exit', label: 'Exit' },
              ]}
              value={formData.event}
              onChange={(v) => setFormData({ ...formData, event: v as typeof formData.event })}
            />
          </Field>
          <Field label="Direction">
            <Segmented
              ariaLabel="Direction"
              options={[
                { value: 'any', label: 'Any' },
                { value: 'long', label: 'Long' },
                { value: 'short', label: 'Short' },
              ]}
              value={formData.direction}
              onChange={(v) => setFormData({ ...formData, direction: v as typeof formData.direction })}
            />
          </Field>
        </div>

        <Field
          label="Interval"
          hint={
            formData.intervalMatch.length === 0
              ? 'Any interval — fires on every timeframe.'
              : `Fires on ${[...formData.intervalMatch].sort((a, b) => a - b).map(fmtInterval).join(', ')}.`
          }
        >
          <div className="flex flex-wrap items-center gap-0.5 rounded-xl bg-background p-1">
            <button
              type="button"
              aria-pressed={formData.intervalMatch.length === 0}
              onClick={() => setFormData({ ...formData, intervalMatch: [] })}
              className={`h-6 px-2 rounded-md text-[12px] font-semibold transition-colors ${
                formData.intervalMatch.length === 0
                  ? 'bg-[rgba(192,132,252,0.14)] text-accent-purple'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              Any
            </button>
            {Array.from(new Set([...INTERVALS, ...customIntervals]))
              .sort((a, b) => a - b)
              .map((n) => {
                const on = formData.intervalMatch.includes(n);
                const isCustom = !INTERVALS.includes(n);
                return (
                  <span
                    key={n}
                    className={`inline-flex items-center h-6 rounded-md text-[12px] font-mono font-medium tabular-nums transition-colors ${
                      on
                        ? 'bg-[rgba(192,132,252,0.14)] text-accent-purple'
                        : 'text-muted-foreground hover:text-foreground hover:bg-hover'
                    }`}
                  >
                    <button
                      type="button"
                      role="checkbox"
                      aria-checked={on}
                      onClick={() => toggleInterval(n)}
                      className={`h-full ${isCustom ? 'pl-2 pr-0.5' : 'px-2'}`}
                    >
                      {fmtInterval(n)}
                    </button>
                    {isCustom && (
                      <button
                        type="button"
                        onClick={() => removeCustomInterval(n)}
                        aria-label={`Remove ${fmtInterval(n)}`}
                        className="h-full pr-1.5 pl-0 text-card-sub hover:text-foreground"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    )}
                  </span>
                );
              })}
            <input
              value={customInterval}
              onChange={(e) => setCustomInterval(e.target.value.replace(/[^0-9]/g, ''))}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  addCustomInterval();
                }
              }}
              inputMode="numeric"
              placeholder="+ min"
              aria-label="Add custom interval in minutes"
              className="h-6 w-12 px-2 rounded-md bg-transparent text-[12px] font-mono tabular-nums text-foreground placeholder:text-muted-foreground/60 focus:outline-none focus:bg-hover"
            />
          </div>
        </Field>
      </Section>

      {/* Action */}
      <Section title="Action">
        <Field
          label="Account override"
          hint="By default this strategy trades the channel's account. Override to force a specific account."
        >
          <StrategyAccountPicker
            accounts={accounts}
            value={formData.accountNumber}
            onChange={(accountNumber) => setFormData({ ...formData, accountNumber })}
            channels={channels}
            channelCodes={formData.channelCodes}
            isLoading={optionsLoading}
            loadError={accountsError}
          />
        </Field>

        <Field label="Instrument">
          <Segmented
            ariaLabel="Instrument"
            options={[
              { value: 'stock', label: 'Stock' },
              { value: 'option', label: 'Option' },
            ]}
            value={formData.instrument}
            onChange={(v) => setFormData({ ...formData, instrument: v as typeof formData.instrument })}
          />
        </Field>

        <Field label="Quantity">
          <Stepper
            value={formData.quantity}
            onChange={(v) => setFormData({ ...formData, quantity: v })}
            min={1}
            max={999}
            ariaLabel="quantity"
          />
        </Field>

        {dollarSizingAllowed && (
          <div className="grid grid-cols-2 gap-3">
            <Field label="Trade size $" hint="Optional. The most one contract may cost. One contract per entry; Quantity is the most different contracts held.">
              <Input
                type="number"
                min={0}
                placeholder="Off"
                value={formData.tradeSizeUsd}
                onChange={(e) => setFormData({ ...formData, tradeSizeUsd: e.target.value })}
                className="h-9 text-sm font-mono bg-hover"
                aria-label="Trade size in dollars"
              />
            </Field>
            <Field label="Max loss (R) $" hint="Optional. Sets the stop so a trade loses at most this.">
              <Input
                type="number"
                min={0}
                placeholder="Off"
                value={formData.maxLossUsd}
                onChange={(e) => setFormData({ ...formData, maxLossUsd: e.target.value })}
                className="h-9 text-sm font-mono text-destructive bg-hover"
                aria-label="Max loss in dollars"
              />
            </Field>
          </div>
        )}

        <div className="grid grid-cols-2 gap-3">
          <Field
            label="Stop loss %"
            action={
              <label className="flex items-center gap-1 cursor-pointer">
                <input
                  type="checkbox"
                  checked={formData.dynamicStopLoss}
                  onChange={(e) => setFormData({ ...formData, dynamicStopLoss: e.target.checked })}
                  className="w-3 h-3 accent-primary"
                />
                <span className="text-micro text-muted-foreground">ATR</span>
              </label>
            }
          >
            <Input
              type="number"
              value={formData.stopLoss}
              onChange={(e) => setFormData({ ...formData, stopLoss: parseFloat(e.target.value) || 0 })}
              className="h-9 text-sm font-mono text-destructive bg-hover"
              disabled={formData.dynamicStopLoss || maxLossOn}
              title={maxLossOn ? 'Set by Max loss (R)' : undefined}
            />
          </Field>

          <Field label="Take profit %">
            <Input
              type="number"
              value={formData.takeProfit}
              onChange={(e) => setFormData({ ...formData, takeProfit: parseFloat(e.target.value) || 0 })}
              className="h-9 text-sm font-mono text-primary bg-hover"
            />
          </Field>
        </div>

        <Field
          label="Trailing stop"
          hint="Ratchets the stop toward the peak mark once the position is open; never loosens. Stamped on each position at open."
        >
          <Segmented
            ariaLabel="Trailing stop"
            options={trailOptionsFor(formData.trail).map((o) => ({ value: o.value, label: o.label }))}
            value={trailKey(formData.trail)}
            onChange={(v) => setFormData({ ...formData, trail: trailOptionsFor(formData.trail).find((o) => o.value === v)?.trail ?? null })}
          />
        </Field>
      </Section>

      {/* Contract & pricing */}
      <Section title={formData.instrument === 'option' ? 'Contract & pricing' : 'Pricing'}>
        {formData.instrument === 'option' && (
          <div className="flex gap-3">
            <div className="basis-[120px] shrink-0">
              <Field
                label="Exp Days"
                hint={expiryHint(formData.fridayExpiry)}
                action={
                  <label className="flex items-center gap-1 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={formData.fridayExpiry}
                      onChange={(e) => setFormData({ ...formData, fridayExpiry: e.target.checked })}
                      className="w-3 h-3 accent-primary"
                      aria-label="Land on the Friday nearest the expiration days"
                    />
                    <span className="text-micro text-muted-foreground">Fri</span>
                  </label>
                }
              >
                <Stepper
                  value={formData.expirationDays}
                  onChange={(v) => setFormData({ ...formData, expirationDays: v })}
                  min={MIN_EXPIRATION_DAYS}
                  max={MAX_EXPIRATION_DAYS}
                  ariaLabel="expiration days"
                />
              </Field>
            </div>
            <div className="flex-1 min-w-0">
              <Field
                label="Delta"
                hint={
                  isVertical
                    ? undefined
                    : formData.strikeByGreeks
                      ? `Strike nearest ~${(formData.delta ?? 50) / 100} real delta, from live quotes.`
                      : 'Counts strikes from ATM (30 = 2 OTM, about 0.45 real delta).'
                }
                action={
                  <span className="flex items-center gap-2">
                    <span className="text-[11px] font-medium text-muted-foreground">
                      {DELTA_HINTS[formData.delta ?? 50] ?? ''}
                    </span>
                    {!isVertical && (
                      <label className="flex items-center gap-1 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={formData.strikeByGreeks}
                          onChange={(e) => setFormData({ ...formData, strikeByGreeks: e.target.checked })}
                          className="w-3 h-3 accent-primary"
                          aria-label="Pick the strike by real delta"
                        />
                        <span className="text-micro text-muted-foreground">Real Δ</span>
                      </label>
                    )}
                  </span>
                }
              >
                <Segmented
                  ariaLabel="Delta"
                  options={DELTAS.map((d) => ({ value: String(d), label: String(d) }))}
                  value={String(formData.delta)}
                  onChange={(v) => setFormData({ ...formData, delta: Number(v) })}
                />
              </Field>
            </div>
          </div>
        )}

        {formData.instrument === 'option' && (
          <Field
            label="Structure"
            hint={
              isVertical
                ? formData.mode === 'live'
                  ? 'Spreads are paper only for now — switch the trading mode to paper.'
                  : formData.spreadEffect === 'debit'
                    ? `Buy signals open a bull call, sell signals a bear put. Delta picks the long leg; the short leg is $${formData.spreadWidth} further out.`
                    : `Buy signals open a bull put, sell signals a bear call. Delta picks the short leg; the long leg is $${formData.spreadWidth} further out.`
                : undefined
            }
          >
            <Segmented
              ariaLabel="Structure"
              options={[
                { value: 'single', label: 'Single' },
                { value: 'vertical', label: 'Vertical' },
              ]}
              value={formData.structure}
              onChange={(v) => setFormData({ ...formData, structure: v as typeof formData.structure })}
            />
          </Field>
        )}

        {isVertical && (
          <div className="flex gap-3">
            <div className="basis-[120px] shrink-0">
              <Field label="Width $">
                <Input
                  type="number"
                  step="0.5"
                  min="0.5"
                  value={formData.spreadWidth ?? ''}
                  onChange={(e) => setFormData({ ...formData, spreadWidth: parseFloat(e.target.value) || 0 })}
                  aria-label="Spread width"
                  className="h-9 text-sm font-mono bg-hover"
                />
              </Field>
            </div>
            <div className="flex-1 min-w-0">
              <Field label="Debit / credit">
                <Segmented
                  ariaLabel="Spread effect"
                  options={[
                    { value: 'debit', label: 'Debit' },
                    { value: 'credit', label: 'Credit' },
                  ]}
                  value={formData.spreadEffect}
                  onChange={(v) => setFormData({ ...formData, spreadEffect: v as typeof formData.spreadEffect })}
                />
              </Field>
            </div>
          </div>
        )}

        <div className="space-y-3">
          <Field label="Open price">
            <Segmented
              ariaLabel="Open price strategy"
              options={PRICE_OPTIONS}
              value={formData.priceStrategyOpen}
              onChange={(v) => setFormData({ ...formData, priceStrategyOpen: v as typeof formData.priceStrategyOpen })}
            />
          </Field>
          <PercentSlider
            label="Buy discount"
            value={formData.discountPercentage}
            onChange={(v) => setFormData({ ...formData, discountPercentage: v })}
            disabled={buyDisabled}
            note={
              buyDisabled
                ? 'Market order — discount not applied.'
                : formData.discountPercentage > 0
                  ? `Buy-to-open ${formData.discountPercentage}% below ${openBaseLabel} (rounds to nickel).`
                  : undefined
            }
          />
        </div>

        <div className="space-y-3">
          <Field label="Close price">
            <Segmented
              ariaLabel="Close price strategy"
              options={PRICE_OPTIONS}
              value={formData.priceStrategyClose}
              onChange={(v) => setFormData({ ...formData, priceStrategyClose: v as typeof formData.priceStrategyClose })}
            />
          </Field>
          <PercentSlider
            label="Sell premium"
            value={formData.discountSellPercentage}
            onChange={(v) => setFormData({ ...formData, discountSellPercentage: v })}
            disabled={sellDisabled}
            note={
              sellDisabled
                ? 'Market exit — premium not applied.'
                : formData.discountSellPercentage > 0
                  ? `Sell-to-close ${formData.discountSellPercentage}% above ${closeBaseLabel} (rounds to nickel).`
                  : undefined
            }
          />
          {timeoutRelevant && (
            <Field
              label="Cancel unfilled after"
              hint="Unfilled buy entries cancel; unfilled sell exits then close at market."
            >
              <Segmented
                ariaLabel="Cancel unfilled order after"
                options={DISCOUNT_TIMEOUTS.map((m) => ({ value: String(m), label: `${m}m` }))}
                value={String(formData.discountTimeoutMinutes)}
                onChange={(v) => setFormData({ ...formData, discountTimeoutMinutes: Number(v) })}
              />
            </Field>
          )}
        </div>
      </Section>

      {/* Scale-in entry — optionally fan one entry into multiple timed groups,
          each its own order block. Single = the one order configured above.
          Blank group cells inherit the strategy-level values above. */}
      <Section title="Scale-in entry">
        <p className="text-[11px] leading-snug text-muted-foreground -mt-1">
          Build a position from multiple orders spread over time instead of one
          all-at-once fill. Each group is its own order; blank cells inherit the
          values set above. Exits still close every group together.
        </p>

        <Segmented
          ariaLabel="Entry mode"
          options={[
            { value: 'single', label: 'Single order' },
            { value: 'multiple', label: 'Multiple (scale-in)' },
          ]}
          value={formData.entryMode}
          onChange={(v) => {
            const mode = v as 'single' | 'multiple';
            setFormData((f) => ({
              ...f,
              entryMode: mode,
              // Seed a first group so the table isn't empty on first switch.
              entryGroups:
                mode === 'multiple' && f.entryGroups.length === 0
                  ? [{ delay_minutes: 0, quantity: f.quantity }]
                  : f.entryGroups,
            }));
          }}
        />

        {formData.entryMode === 'multiple' && (
          <div className="space-y-2">
            {/* One compact card per group — two rows of mini-fields so it never
                overflows the narrow sidebar. Blank inputs show the inherited
                strategy default as placeholder; Δ and Cancel are click-to-cycle. */}
            {formData.entryGroups.map((g, i) => {
              const delay = g.delay_minutes ?? 0;
              return (
                <div key={i} className="rounded-xl bg-background p-2.5 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-meta font-semibold tabular-nums text-foreground">
                      #{i + 1}
                      <span className="ml-1 font-normal text-muted-foreground">
                        {delay === 0 ? 'now' : `+${delay}m`}
                      </span>
                    </span>
                    <button
                      type="button"
                      onClick={() => removeGroup(i)}
                      aria-label={`Remove group ${i + 1}`}
                      className="flex h-6 w-6 items-center justify-center rounded-lg text-muted-foreground/70 transition-colors hover:bg-hover hover:text-destructive"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>

                  {/* Row 1 — entry shape */}
                  <div className={`grid gap-1.5 ${formData.instrument === 'option' ? 'grid-cols-3' : 'grid-cols-2'}`}>
                    <MiniField label="Delay m">
                      <input
                        type="number"
                        aria-label={`Group ${i + 1} delay (minutes)`}
                        className={GROUP_CELL_CLS}
                        value={g.delay_minutes ?? 0}
                        min={0}
                        onChange={(e) => updateGroup(i, { delay_minutes: cellNum(e.target.value) ?? 0 })}
                      />
                    </MiniField>
                    <MiniField label="Qty">
                      <input
                        type="number"
                        aria-label={`Group ${i + 1} quantity`}
                        className={GROUP_CELL_CLS}
                        placeholder={String(formData.quantity)}
                        value={g.quantity ?? ''}
                        min={1}
                        onChange={(e) => updateGroup(i, { quantity: cellNum(e.target.value) })}
                      />
                    </MiniField>
                    {formData.instrument === 'option' && (
                      <MiniField label="Delta">
                        {/* Click to cycle the preset deltas (and back to inherit). */}
                        <button
                          type="button"
                          aria-label={`Group ${i + 1} delta (click to change)`}
                          title="Click to cycle delta · grayed = inherits the strategy delta"
                          onClick={() => {
                            const order: (number | undefined)[] = [undefined, ...DELTAS];
                            const idx = order.findIndex((d) => d === (g.delta ?? undefined));
                            updateGroup(i, { delta: order[(idx + 1) % order.length] });
                          }}
                          className={`${GROUP_CELL_CLS} cursor-pointer font-medium hover:bg-chip ${
                            g.delta == null ? 'text-muted-foreground/40' : 'text-foreground'
                          }`}
                        >
                          {g.delta ?? formData.delta}
                        </button>
                      </MiniField>
                    )}
                  </div>

                  {/* Row 2 — price ladder + per-group risk + cancel */}
                  <div className="grid grid-cols-4 gap-1.5">
                    <MiniField label="Off %">
                      <input
                        type="number"
                        aria-label={`Group ${i + 1} price offset %`}
                        className={GROUP_CELL_CLS}
                        placeholder="0"
                        value={g.price_offset_pct ?? ''}
                        onChange={(e) => updateGroup(i, { price_offset_pct: cellNum(e.target.value) })}
                      />
                    </MiniField>
                    <MiniField label="TP %">
                      <input
                        type="number"
                        aria-label={`Group ${i + 1} take profit %`}
                        className={GROUP_CELL_CLS}
                        placeholder={String(formData.takeProfit)}
                        value={g.take_profit ?? ''}
                        onChange={(e) => updateGroup(i, { take_profit: cellNum(e.target.value) })}
                      />
                    </MiniField>
                    <MiniField label="SL %">
                      <input
                        type="number"
                        aria-label={`Group ${i + 1} stop loss %`}
                        className={GROUP_CELL_CLS}
                        placeholder={String(formData.stopLoss)}
                        value={g.stop_loss ?? ''}
                        onChange={(e) => updateGroup(i, { stop_loss: cellNum(e.target.value) })}
                      />
                    </MiniField>
                    <MiniField label="Cancel">
                      <div className="flex items-center gap-0.5">
                        {/* Click to cycle the unfilled-cancel timeout. "—" = none. */}
                        <button
                          type="button"
                          aria-label={`Group ${i + 1} cancel after (click to change)`}
                          title="Click to cycle the unfilled-cancel timeout · — = no timeout"
                          onClick={() => {
                            const order: (number | undefined)[] = [undefined, ...DISCOUNT_TIMEOUTS];
                            const idx = order.findIndex((m) => m === (g.cancel_after_minutes ?? undefined));
                            updateGroup(i, { cancel_after_minutes: order[(idx + 1) % order.length] });
                          }}
                          className={`${GROUP_CELL_CLS} min-w-0 cursor-pointer font-medium hover:bg-chip ${
                            g.cancel_after_minutes == null ? 'text-muted-foreground/40' : 'text-foreground'
                          }`}
                        >
                          {g.cancel_after_minutes == null ? '—' : `${g.cancel_after_minutes}m`}
                        </button>
                        <button
                          type="button"
                          aria-label={`Group ${i + 1} cancel fallback: ${(g.cancel_fallback ?? 'skip') === 'market' ? 'market' : 'skip'}`}
                          title="On timeout: skip the rung or fall back to a market order"
                          disabled={g.cancel_after_minutes == null}
                          onClick={() =>
                            updateGroup(i, {
                              cancel_fallback: (g.cancel_fallback ?? 'skip') === 'market' ? 'skip' : 'market',
                            })
                          }
                          className={`h-7 w-8 shrink-0 rounded-lg text-meta font-mono font-semibold transition-colors disabled:opacity-30 ${
                            (g.cancel_fallback ?? 'skip') === 'market'
                              ? 'bg-[rgba(62,215,140,0.12)] text-primary'
                              : 'bg-hover text-muted-foreground hover:text-foreground'
                          }`}
                        >
                          {(g.cancel_fallback ?? 'skip') === 'market' ? 'mkt' : 'skip'}
                        </button>
                      </div>
                    </MiniField>
                  </div>
                </div>
              );
            })}

            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={addGroup}
                disabled={formData.entryGroups.length >= 10}
                className="inline-flex items-center gap-1 h-7 px-2.5 rounded-[10px] bg-[rgba(62,215,140,0.12)] text-[12px] font-semibold text-primary transition-colors hover:bg-[rgba(62,215,140,0.18)] disabled:opacity-40"
              >
                <Plus className="h-3.5 w-3.5" /> Add group
              </button>
              <button
                type="button"
                onClick={splitQuantityEvenly}
                title={`Split ${formData.quantity} across ${formData.entryGroups.length} groups`}
                className="h-7 px-2.5 rounded-[10px] bg-hover text-[12px] font-medium text-muted-foreground transition-colors hover:bg-chip hover:text-foreground"
              >
                Split {formData.quantity}
              </button>
              <button
                type="button"
                onClick={() => spreadDelaysEvenly(5)}
                title="Re-stamp delays at 0, 5, 10, … minutes"
                className="h-7 px-2.5 rounded-[10px] bg-hover text-[12px] font-medium text-muted-foreground transition-colors hover:bg-chip hover:text-foreground"
              >
                Even 5m
              </button>
            </div>

            {formData.entryGroups.length > 0 && (() => {
              const n = formData.entryGroups.length;
              const qtyParts = formData.entryGroups.map((g) => g.quantity ?? formData.quantity);
              const maxDelay = Math.max(...formData.entryGroups.map((g) => g.delay_minutes ?? 0));
              const deltaStr =
                formData.instrument === 'option'
                  ? ` · ${formData.entryGroups.map((g) => g.delta ?? formData.delta).join('/')}Δ`
                  : '';
              return (
                <p className="text-meta font-mono leading-snug text-primary -mt-0.5">
                  {n} group{n > 1 ? 's' : ''} · {groupTotalQty} ct ({qtyParts.join('+')}){deltaStr}
                  {maxDelay > 0 ? ` · over ${maxDelay}m` : ' · all at once'}
                </p>
              );
            })()}
          </div>
        )}
      </Section>

      {/* Open windows */}
      <Section title="Open windows (ET)">
        <EntryWindowsField
          value={formData.timeSegments}
          loaded={loadedWindows}
          endPolicy={formData.windowEndPolicy}
          onChange={(timeSegments) => setFormData({ ...formData, timeSegments })}
        />
      </Section>

      {/* Close policy — soft (let positions ride / exit via signal·SL·TP)
          vs hard (force-close at each window end and/or at the bell). The two
          decisions are independent: a strategy can soft-close intraday and
          still have an EOD safety net via Auto Market Close, or hard-close
          every window and skip the EOD chip entirely. */}
      <Section title="Close policy">
        <p className="text-[11px] leading-snug text-muted-foreground -mt-1">
          How this strategy <strong className="font-semibold text-foreground">closes</strong> positions.
          Inbound close signals from your alerts always execute on top of these rules.
        </p>

        {formData.timeSegments.length > 0 && (
          <Field label="When a trading window ends">
            <Segmented
              ariaLabel="Window-end close policy"
              options={windowEndPolicy(loadedWindows) === 'mixed' ? WINDOW_END_OPTIONS_WITH_MIX : WINDOW_END_OPTIONS}
              value={windowEndPolicy(formData.timeSegments)}
              onChange={(v) => pickWindowEndPolicy(v as WindowEndPolicy)}
            />
            <WindowEndNote windows={formData.timeSegments} />
          </Field>
        )}

        <Field label="End of day (15:58 ET)">
          <Segmented
            ariaLabel="End of day"
            options={[
              { value: 'off', label: 'Off' },
              { value: 'on', label: 'Auto Market Close' },
            ]}
            value={formData.autoClose ? 'on' : 'off'}
            onChange={(v) => setFormData({ ...formData, autoClose: v === 'on' })}
          />
          <p className="text-micro leading-snug text-muted-foreground mt-1.5">
            {formData.autoClose ? (
              <>
                <strong className="text-foreground">Hard close at 15:58 ET</strong> (12:58 on
                early-close days). Every open position of this strategy closes two minutes before the
                bell, whatever the window-end policy says.
              </>
            ) : (
              <>
                <strong className="text-foreground">Only a swing account holds overnight.</strong> On an
                intraday account every open position still closes at 15:58 ET (12:58 on early-close days).
              </>
            )}
          </p>
        </Field>
      </Section>

    </div>
  );

  const actionButtons = (
    <div className="bg-popover shadow-[0_-12px_24px_rgba(16,17,23,0.35)] p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
      <div className="flex gap-2">
        <Button onClick={onClose} variant="outline" className="flex-1 h-9 text-sm">
          Cancel
        </Button>
        <Button onClick={handleSubmit} disabled={saving || !isFormValid()} className="flex-1 h-9 text-sm">
          {saving ? 'Saving…' : strategy ? 'Save changes' : 'Create strategy'}
        </Button>
      </div>
    </div>
  );

  // Mobile page mode: own flex column so the action bar is a flush, sticky footer
  // (the content scrolls above it instead of being overlaid by a fixed bar).
  if (isMobilePage) {
    return (
      <div className="flex flex-col h-full">
        <div className="flex-1 overflow-y-auto overscroll-contain p-4">
          {formContent}
        </div>
        {actionButtons}
      </div>
    );
  }

  // Desktop sidebar mode
  return (
    <Sidebar collapsible="none" className="w-[400px] max-w-full bg-popover z-40 fixed right-0 top-0 h-full shadow-2xl shadow-black/50 flex flex-col">
      <SidebarHeader className="relative flex items-center px-4 py-3 min-h-0 shrink-0">
        <span className="font-semibold text-sm mx-auto">
          {strategy ? 'Edit Strategy' : 'New Strategy'}
        </span>
        <button
          type="button"
          onClick={onClose}
          className="absolute right-2 top-1/2 -translate-y-1/2 h-7 w-7 p-0 flex items-center justify-center rounded-lg hover:bg-hover transition"
          aria-label="Close sidebar"
        >
          <X className="h-4 w-4" />
        </button>
      </SidebarHeader>

      <SidebarContent className="flex-1 overflow-y-auto overflow-x-hidden min-h-0">
        <SidebarGroup>
          <SidebarGroupContent className="p-4">
            {formContent}
          </SidebarGroupContent>
        </SidebarGroup>
      </SidebarContent>

      <div className="shrink-0">
        {actionButtons}
      </div>
    </Sidebar>
  );
}
