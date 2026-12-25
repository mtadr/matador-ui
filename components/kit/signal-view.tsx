'use client';

import { ArrowRight, ChevronRight, CircleCheck, CircleSlash } from 'lucide-react';
import { PriceChart } from '@/components/price-chart';
import { ModeChip } from '@/components/strategies/section-ui';
import type { FlowSignal } from '@/lib/kit/signals';
import { cn } from '@/lib/utils';
import { convertUTCtoEastern } from '@/utils/date-utils';

const signedDollars = (n: number) => `${n < 0 ? '−' : '+'}$${Math.abs(n).toLocaleString('en-US')}`;
const clock = (iso: string) => new Date(iso).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', second: '2-digit', timeZone: 'America/New_York' });
const dayOf = (iso: string) => new Date(iso).toLocaleDateString('en-CA', { timeZone: 'America/New_York' });

function Order({ order }: { order: NonNullable<FlowSignal['order']> }) {
  return (
    <section className="space-y-2" aria-label="Order">
      <h3 className="px-1 text-[13px] font-bold">Order</h3>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-[14px] bg-elevated px-4 py-3 text-sm">
        <span className="rounded-md bg-[rgba(62,215,140,0.12)] px-2 py-0.5 text-micro font-bold tracking-[0.06em] text-primary">FILLED</span>
        <span className="font-semibold">{order.action}</span>
        <span className="break-all font-mono text-xs text-muted-foreground">{order.symbol}</span>
        <span className="font-mono">{order.quantity}× @ ${order.price.toFixed(2)}</span>
        <span className="inline-flex items-center gap-2 font-mono text-xs text-muted-foreground"><ModeChip mode={order.mode} />{order.account}</span>
        {order.pnl !== null && <span className={cn('ml-auto font-mono font-semibold', order.pnl < 0 ? 'text-destructive' : 'text-primary')}>{signedDollars(order.pnl)}</span>}
      </div>
    </section>
  );
}

function Related({ related, onOpen }: { related: NonNullable<FlowSignal['related']>; onOpen: () => void }) {
  const entry = related.event === 'entry';
  return (
    <button type="button" onClick={onOpen} className="group flex w-full items-center gap-2 rounded-[14px] bg-elevated px-4 py-3 text-left transition-colors hover:bg-hover">
      <span className={cn('shrink-0 rounded-md px-2 py-0.5 text-micro font-bold uppercase tracking-[0.06em]', entry ? 'bg-[rgba(62,215,140,0.10)] text-primary' : 'bg-[rgba(251,113,133,0.10)] text-destructive')}>{related.event}</span>
      <span className="text-xs text-muted-foreground">{entry ? 'Opened by' : 'Closed by'}</span>
      <span className="text-sm font-bold">{related.ticker}</span>
      <span className={cn('text-xs font-bold', related.action === 'buy' ? 'text-primary' : 'text-destructive')}>{related.action.toUpperCase()}</span>
      <span className="ml-auto whitespace-nowrap font-mono text-meta text-card-sub">{convertUTCtoEastern(related.created_at, 'MM/dd hh:mm a', false)}</span>
      <ChevronRight className="h-3.5 w-3.5 shrink-0 text-muted-foreground/60 group-hover:text-foreground" aria-hidden="true" />
    </button>
  );
}

/** What one signal did: the outcome, the chart around it, its order and each step. */
export function SignalView({ signal, onOpenRelated }: { signal: FlowSignal; onOpenRelated: (related: NonNullable<FlowSignal['related']>) => void }) {
  const { outcome, order, related, steps } = signal;
  const Icon = outcome.tone === 'good' ? CircleCheck : CircleSlash;
  const executions = related ? [{ time: Math.floor(Date.parse(related.created_at) / 1000), side: related.action, label: related.event === 'entry' ? 'ENTRY' : 'EXIT' }] : [];
  return (
    <div className="space-y-4">
      <p className={cn('flex items-center gap-2 rounded-[14px] px-4 py-3 text-sm font-semibold', outcome.tone === 'good' ? 'bg-[rgba(62,215,140,0.08)] text-primary' : 'bg-elevated text-muted-foreground')}>
        <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />{outcome.text}
      </p>
      <p className="rounded-[14px] bg-elevated px-4 py-3 text-sm text-muted-foreground">{signal.comment}</p>
      {related && <Related related={related} onOpen={() => onOpenRelated(related)} />}
      <div className="h-[360px] overflow-hidden rounded-[18px] bg-[#0F0F0F]">
        <PriceChart key={signal.id} ticker={signal.ticker} executions={executions} dateAnchor={dayOf(signal.created_at)} notificationTime={signal.created_at} notificationAction={signal.action} />
      </div>
      {order && <Order order={order} />}
      <section className="space-y-2" aria-label="What happened">
        <h3 className="px-1 text-[13px] font-bold">What happened</h3>
        <ol className="rounded-[14px] bg-elevated px-4 py-2">
          {steps.map((s) => (
            <li key={s.at + s.text} className="flex items-center gap-3 py-1.5 text-[13px] text-muted-foreground">
              <ArrowRight className="h-3 w-3 shrink-0 text-card-sub" aria-hidden="true" /><span className="min-w-0 flex-1">{s.text}</span>
              <span className="shrink-0 font-mono text-meta text-card-sub">{clock(s.at)}</span>
            </li>
          ))}
        </ol>
      </section>
    </div>
  );
}
