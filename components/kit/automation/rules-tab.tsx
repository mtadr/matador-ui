'use client';

import { useState } from 'react';
import { ArrowRight, CalendarX, ChevronDown, Dog, Gauge, Hourglass, Layers, MoveHorizontal, Plus, ShieldCheck, Sunrise, Target, Timer, Trash2, TrendingDown, X, type LucideIcon } from 'lucide-react';
import { AddForm, ChoiceList, FormField } from '@/components/kit/automation/add-form';
import { MoodGauge } from '@/components/kit/automation/mood-gauge';
import { useSample } from '@/components/kit/automation/use-sample';
import { EmptyState, ErrorState, GroupLabel, LoadingRows, ModeChip, RowCard, RowSwitch, ScopeChip, SectionHeader, StatusChip, countLabel } from '@/components/strategies/section-ui';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { RULE_KINDS, ruleLine, type RuleArea, type RuleEvent, type RulesView, type SampleRule } from '@/lib/kit/rules';
import { cn } from '@/lib/utils';

const COPY = {
  watchdog: { title: 'Watchdog', description: 'Watches open positions and steps in before a loss grows.', history: 'History', empty: 'No rules yet', icon: Dog },
  checks: { title: 'Entry checks', description: 'Reads the market before each entry and says what it would do.', history: 'Advice history', empty: 'No checks yet', icon: ShieldCheck },
} as const;

const KIND_ICONS: Record<string, LucideIcon> = {
  stop: TrendingDown, target: Target, time: Timer, daily: CalendarX, order: Hourglass,
  spread: MoveHorizontal, opening: Sunrise, trades: Layers, mood: Gauge,
};

const when = (iso: string) => new Date(iso).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: 'America/New_York' });

const counts = (rules: SampleRule[]) => countLabel(rules.filter((r) => r.enabled).length, rules.filter((r) => !r.enabled).length);

interface RowActions {
  onToggle: () => void;
  onDelete: () => void;
}

function RuleRow({ rule, onToggle, onDelete }: { rule: SampleRule } & RowActions) {
  const [open, setOpen] = useState(false);
  const kind = RULE_KINDS[rule.area][rule.kind];
  const check = rule.area === 'checks';
  return (
    <RowCard className="min-w-0">
      <div className="flex items-center gap-3 py-2.5 pl-4 pr-2">
        <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} className="min-w-0 flex-1 space-y-1.5 rounded-xl py-1 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
          <span className="flex min-w-0 flex-wrap items-center gap-2">
            <ChevronDown className={cn('h-3.5 w-3.5 shrink-0 text-card-sub transition-transform', open && 'rotate-180')} aria-hidden="true" />
            <span className={cn('truncate text-[14.5px] font-semibold', rule.enabled ? 'text-foreground' : 'text-card-sub')}>{rule.name}</span>
            {check ? <StatusChip tone={rule.blocks ? 'block' : 'warn'}>{rule.blocks ? 'Blocks' : 'Advises'}</StatusChip> : <ModeChip mode={rule.mode} dim={!rule.enabled} />}
          </span>
          <span className="flex min-w-0 flex-wrap items-center gap-2 pl-5 text-[12.5px] text-muted-foreground">
            {check ? (
              <>
                <span className="text-card-sub">When</span>
                <span className="rounded-[7px] bg-hover px-1.5 py-0.5 font-mono text-xs text-foreground">{ruleLine(rule)}</span>
                <ArrowRight className="h-3.5 w-3.5 shrink-0 text-card-sub" aria-label="then" />
                <span className="text-foreground">{rule.blocks ? 'Skip the entry' : 'Say so'}</span>
              </>
            ) : (
              <><ScopeChip>{kind.label}</ScopeChip><span className="font-mono text-xs">{ruleLine(rule)}</span><span aria-hidden="true">·</span><span className="font-mono text-xs">{rule.scope}</span></>
            )}
          </span>
        </button>
        {check && <div className="hidden shrink-0 items-center gap-1.5 sm:flex"><ScopeChip>{rule.scope}</ScopeChip><ModeChip mode={rule.mode} dim={!rule.enabled} /></div>}
        <RowSwitch checked={rule.enabled} onCheckedChange={onToggle} label={rule.name} />
      </div>
      {open && (
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 pb-3 pl-9 text-xs text-muted-foreground">
          <p>{kind.about}</p>
          <Button variant="ghost" size="sm" className="ml-auto hover:text-destructive" onClick={onDelete}><Trash2 />Delete</Button>
        </div>
      )}
    </RowCard>
  );
}

function History({ label, events }: { label: string; events: RuleEvent[] }) {
  return (
    <section className="min-w-0 space-y-2" aria-label={label}>
      <GroupLabel>{label}</GroupLabel>
      <RowCard className="py-1">
        {events.map((e) => (
          <div key={e.id} className="flex items-center justify-between gap-3 px-4 py-2.5 text-xs">
            <span className="min-w-0 truncate"><span className="font-semibold text-foreground">{e.title}</span><span className="text-muted-foreground"> · {e.detail}</span></span>
            <span className="shrink-0 font-mono text-meta text-card-sub">{when(e.at)}</span>
          </div>
        ))}
      </RowCard>
    </section>
  );
}

function NewRule({ area, onSave, onClose }: { area: RuleArea; onSave: (fields: Record<string, string>) => Promise<boolean>; onClose: () => void }) {
  const kinds = RULE_KINDS[area];
  const [kind, setKind] = useState(Object.keys(kinds)[0]);
  return (
    <AddForm action="Create rule" note={kinds[kind].about} onSave={onSave} onClose={onClose}>
      <FormField label="Type" htmlFor="rule-kind">
        <ChoiceList id="rule-kind" name="kind" value={kind} onChange={setKind} choices={Object.entries(kinds).map(([id, k]) => ({ value: id, label: k.label, hint: k.about, icon: KIND_ICONS[id] }))} />
      </FormField>
      <FormField label="Name" htmlFor="rule-name"><Input id="rule-name" name="name" placeholder="e.g. My first rule" /></FormField>
      <FormField label={`Limit (${kinds[kind].unit})`} htmlFor="rule-value"><Input key={kind} id="rule-value" name="value" type="number" min="1" defaultValue={kinds[kind].start} /></FormField>
    </AddForm>
  );
}

export function RulesTab({ area }: { area: RuleArea }) {
  const [adding, setAdding] = useState(false);
  const { data, error, load, send } = useSample<RulesView>(`rules/${area}`);
  const { title, description, history, empty, icon: Icon } = COPY[area];
  if (error) return <ErrorState title={`${title} did not load`} message={error} onRetry={load} />;
  if (!data) return <LoadingRows count={4} />;
  const { rules, mood, history: events } = data;
  const isLive = (r: SampleRule) => area === 'watchdog' && r.mode !== 'paper';
  const groups = [
    { label: area === 'watchdog' ? 'Live guardrails' : null, rows: rules.filter(isLive) },
    { label: area === 'watchdog' ? 'Paper rules' : null, rows: rules.filter((r) => !isLive(r)) },
  ].filter((g) => g.rows.length > 0);
  return (
    <div className="w-full space-y-6">
      <SectionHeader
        title={title}
        count={counts(rules)}
        description={description}
        notes={<span>Sample rules. They show the screen and change no trades.</span>}
        actions={<Button size="sm" variant={adding ? 'secondary' : 'default'} onClick={() => setAdding(!adding)}>{adding ? <X /> : <Plus />}{adding ? 'Cancel' : 'New rule'}</Button>}
      />
      {adding && <NewRule area={area} onClose={() => setAdding(false)} onSave={(fields) => send('POST', `rules/${area}`, fields, `${fields.name} is on`)} />}
      {mood && <MoodGauge mood={mood} />}
      <div className="grid gap-6 xl:grid-cols-2 xl:items-start">
        <div className="min-w-0 space-y-5">
          {groups.length === 0 && <EmptyState icon={<Icon className="h-8 w-8" />} title={empty} body="Press New rule to add one." />}
          {groups.map(({ label, rows }) => (
            <section key={label ?? 'rules'} className="space-y-1.5" aria-label={label ?? title}>
              <GroupLabel hint={label ? counts(rows) : undefined}>{label ?? 'Rules'}</GroupLabel>
              {rows.map((r) => (
                <RuleRow key={r.id} rule={r} onToggle={() => void send('PATCH', `rules/${r.id}`, { enabled: !r.enabled }, `${r.name} ${r.enabled ? 'off' : 'on'}`)} onDelete={() => void send('DELETE', `rules/${r.id}`, undefined, `${r.name} deleted`)} />
              ))}
            </section>
          ))}
        </div>
        <History label={history} events={events} />
      </div>
    </div>
  );
}
