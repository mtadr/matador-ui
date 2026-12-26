'use client';

import { useEffect, useRef, useState } from 'react';
import { Activity, ArrowDownToLine, ArrowRight, BellRing, CalendarClock, CalendarX, ChevronDown, Copy, Dog, Gauge, Hourglass, Layers, LayoutTemplate, LifeBuoy, MoveHorizontal, Percent, Plus, Scale, ShieldCheck, Sunrise, Sunset, Target, Timer, Trash2, TrendingDown, TrendingUp, Undo2, Wallet, Waves, X, type LucideIcon } from 'lucide-react';
import { CheckTemplateGallery } from '@/components/check-templates';
import { AddForm, ChoiceList, FormField } from '@/components/kit/automation/add-form';
import { DocsButton } from '@/components/kit/automation/docs-button';
import { MoodGauge } from '@/components/kit/automation/mood-gauge';
import { useSample } from '@/components/kit/automation/use-sample';
import { useTemplates, type RuleDraft } from '@/components/kit/automation/use-templates';
import { EmptyState, ErrorState, GroupLabel, LoadingRows, ModeChip, RowCard, RowSwitch, ScopeChip, SectionHeader, StatusChip, countLabel } from '@/components/strategies/section-ui';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { WatchdogTemplateGallery } from '@/components/watchdog-templates';
import { ADVICE } from '@/lib/kit/rule-templates';
import { RULE_KINDS, ruleLine, type RuleArea, type RuleEvent, type RulesView, type SampleRule } from '@/lib/kit/rules';
import { cn } from '@/lib/utils';

const COPY = {
  watchdog: { title: 'Watchdog', description: 'Watches open positions and steps in before a loss grows.', history: 'History', empty: 'No rules yet', icon: Dog },
  checks: { title: 'Entry checks', description: 'Reads the market before each entry and says what it would do.', history: 'Advice history', empty: 'No checks yet', icon: ShieldCheck },
} as const;

const KIND_ICONS: Record<string, LucideIcon> = {
  stop: TrendingDown, target: Target, time: Timer, daily: CalendarX, order: Hourglass,
  spread: MoveHorizontal, opening: Sunrise, trades: Layers, mood: Gauge,
  alert: BellRing, giveback: Undo2, cap: Layers, size: Scale, trail: Percent, atr: Activity, even: ShieldCheck, missing: LifeBuoy,
  tighten: ArrowDownToLine, peak: TrendingDown, chandelier: TrendingUp, bell: Sunset,
  chop: Waves, vix: Activity, event: CalendarClock, same: Copy, cash: Wallet, green: TrendingUp, loss: TrendingDown,
  high: ArrowDownToLine, range: Sunrise, late: Sunset,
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
                <span className="text-foreground">{rule.blocks ? 'Skip the entry' : rule.advice ? ADVICE[rule.advice].label : 'Say so'}</span>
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

function NewRule({ area, draft, onSave, onClose }: { area: RuleArea; draft: RuleDraft | null; onSave: (fields: Record<string, string>) => Promise<boolean>; onClose: () => void }) {
  const kinds = RULE_KINDS[area];
  const [kind, setKind] = useState(draft?.kind ?? Object.keys(kinds)[0]);
  const form = useRef<HTMLDivElement>(null);
  // Customize is pressed further down the page: bring the filled form into view.
  useEffect(() => { if (draft) form.current?.scrollIntoView({ block: 'start', behavior: 'smooth' }); }, [draft]);
  return (
    <div ref={form} className="scroll-mt-4">
      <AddForm action="Create rule" note={draft ? `${kinds[kind].about} ${draft.covers}` : kinds[kind].about} onSave={onSave} onClose={onClose}>
        <FormField label="Type" htmlFor="rule-kind">
          <ChoiceList id="rule-kind" name="kind" value={kind} onChange={setKind} choices={Object.entries(kinds).map(([id, k]) => ({ value: id, label: k.label, hint: k.about, icon: KIND_ICONS[id] }))} />
        </FormField>
        <FormField label="Name" htmlFor="rule-name"><Input id="rule-name" name="name" placeholder="e.g. My first rule" defaultValue={draft?.name} /></FormField>
        <FormField label={`Limit (${kinds[kind].unit})`} htmlFor="rule-value"><Input key={kind} id="rule-value" name="value" type="number" min="0" step="any" defaultValue={kind === draft?.kind ? draft.value : kinds[kind].start} /></FormField>
      </AddForm>
    </div>
  );
}

export function RulesTab({ area }: { area: RuleArea }) {
  const [adding, setAdding] = useState(false);
  const { data, error, load, send } = useSample<RulesView>(`rules/${area}`);
  const templates = useTemplates(area, data?.rules ?? [], send, () => setAdding(true));
  const { title, description, history, empty, icon: Icon } = COPY[area];
  if (error) return <ErrorState title={`${title} did not load`} message={error} onRetry={load} />;
  if (!data) return <LoadingRows count={4} />;
  const { rules, mood, history: events, accounts } = data;
  const closeForm = () => { setAdding(false); templates.clearDraft(); };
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
        actions={(
          <>
            <Button size="sm" variant={templates.open ? 'secondary' : 'ghost'} onClick={templates.toggle} aria-pressed={templates.open}><LayoutTemplate />Templates</Button>
            <DocsButton section={area === 'watchdog' ? 'watchdog' : 'entry-checks'} />
            <Button size="sm" variant={adding ? 'secondary' : 'default'} onClick={() => (adding ? closeForm() : setAdding(true))}>{adding ? <X /> : <Plus />}{adding ? 'Cancel' : 'New rule'}</Button>
          </>
        )}
      />
      {/* A new draft starts the form again. */}
      {adding && (
        <NewRule key={templates.draft?.key} area={area} draft={templates.draft} onClose={closeForm} onSave={(fields) => send('POST', `rules/${area}`, { ...templates.draft?.extra, ...fields }, `${fields.name} is on`)} />
      )}
      {templates.open && area === 'watchdog' && <WatchdogTemplateGallery existing={rules} accounts={accounts} busy={templates.busy} {...templates.watchdog} />}
      {templates.open && area === 'checks' && <CheckTemplateGallery existing={rules} accounts={accounts} busy={templates.busy} {...templates.checks} />}
      {mood && <MoodGauge mood={mood} />}
      <div className="grid gap-6 xl:grid-cols-2 xl:items-start">
        <div className="min-w-0 space-y-5">
          {groups.length === 0 && <EmptyState icon={<Icon className="h-8 w-8" />} title={empty} body="Press New rule, or start from a template." />}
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
