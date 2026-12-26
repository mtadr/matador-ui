'use client';

import { ChevronRight } from 'lucide-react';
import { ReplayTradeButton } from '@/components/kit/position-replay';
import OptionPriceChart from '@/components/option-price-chart';
import { OptionsChain } from '@/components/options-chain';
import { PriceChart } from '@/components/price-chart';
import { SignalOutcomeLine } from '@/components/signal-outcome-line';
import { ModeChip } from '@/components/strategies/section-ui';
import type { FlowSignal, SignalOrder, SignalPosition } from '@/lib/kit/signals';
import { cn } from '@/lib/utils';
import { convertUTCtoEastern } from '@/utils/date-utils';
import { parseOptionSymbol } from '@/utils/option-utils';
import { fmtSignedMoney } from '@/utils/position-metrics';

const LABEL = 'text-[11px] font-bold uppercase tracking-[0.1em] text-card-sub';
const time = (iso: string) => convertUTCtoEastern(iso, 'hh:mm a', false);
const dayOf = (iso: string) => new Date(iso).toLocaleDateString('en-CA', { timeZone: 'America/New_York' });
const longDate = (day: string) => new Date(`${day}T12:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });

/** "MSFT 430.00 Put" for an option, "MSFT shares" for stock; a spread keeps its own name. */
function nameOf(symbol: string): string {
  const option = parseOptionSymbol(symbol);
  if (option) return `${option.main} ${option.strike} ${option.optionType}`;
  return symbol.includes(' ') ? `${symbol} spread` : `${symbol} shares`;
}

function Related({ related, onOpen }: { related: NonNullable<FlowSignal['related']>; onOpen: () => void }) {
  const entry = related.event === 'entry';
  return (
    <button type="button" onClick={onOpen} className="group flex w-full items-center gap-2 rounded-[14px] bg-elevated px-4 py-3 text-left transition-colors hover:bg-hover">
      <span className={cn('shrink-0 rounded-md px-2 py-0.5 text-micro font-bold uppercase tracking-[0.06em]', entry ? 'bg-[rgba(62,215,140,0.10)] text-primary' : 'bg-[rgba(251,113,133,0.10)] text-destructive')}>{related.event}</span>
      <span className="shrink-0 text-xs text-muted-foreground max-md:sr-only">{entry ? 'Opened by' : 'Closed by'}</span>
      <span className="text-sm font-bold">{related.ticker}</span>
      <span className={cn('text-xs font-bold', related.action === 'buy' ? 'text-primary' : 'text-destructive')}>{related.action.toUpperCase()}</span>
      <span className="min-w-0 truncate text-xs text-card-sub max-md:hidden">· {related.strategy_name}</span>
      <span className="ml-auto whitespace-nowrap font-mono text-meta text-card-sub">{convertUTCtoEastern(related.created_at, 'MM/dd hh:mm a', false)}</span>
      <ChevronRight className="h-3.5 w-3.5 shrink-0 text-muted-foreground/60 group-hover:text-foreground" aria-hidden="true" />
    </button>
  );
}

/** What the option, or the whole spread, was quoted at from the open to the close. */
function OptionPrice({ position }: { position: SignalPosition }) {
  return (
    <section className="space-y-2" aria-label="Option price history">
      <div className="flex items-baseline gap-2 px-1">
        <h3 className="text-[13px] font-bold">{position.kind === 'spread' ? 'Spread price' : 'Option price'}</h3>
        <span className="text-xs text-card-sub">{nameOf(position.symbol)}</span>
      </div>
      <OptionPriceChart
        symbol={position.symbol} fromMs={Date.parse(position.openAt)} toMs={Date.parse(position.closeAt)}
        entryPrice={position.openPrice} exitPrice={position.closePrice} entryTimeMs={Date.parse(position.openAt)} exitTimeMs={Date.parse(position.closeAt)}
        stopPrice={position.optionStop} isOpen={false} height={220} hideOnError={false} showLegend
      />
    </section>
  );
}

function Position({ ticker, position }: { ticker: string; position: SignalPosition }) {
  const won = position.pnl >= 0;
  const sameDay = dayOf(position.openAt) === dayOf(position.closeAt);
  const opened = sameDay ? time(position.openAt) : convertUTCtoEastern(position.openAt, 'MM/dd hh:mm a', false);
  return (
    <section aria-label="Position" className={cn('rounded-[18px] p-4', won ? 'bg-[rgba(62,215,140,0.06)]' : 'bg-[rgba(251,113,133,0.06)]')}>
      <div className="flex items-start justify-between gap-3">
        <h3 className="flex min-w-0 flex-wrap items-baseline gap-x-2">
          <span className="font-mono text-2xl font-semibold">{position.quantity}x</span>
          <span className="text-lg font-semibold">{nameOf(position.symbol)}</span>
        </h3>
        <div className="flex shrink-0 items-center gap-2">
          <ReplayTradeButton ticker={ticker} position={position} />
          <ModeChip mode={position.mode} />
        </div>
      </div>
      <div className="mt-2 flex flex-wrap items-end justify-between gap-3">
        <div className="space-y-1 text-sm text-muted-foreground">
          <p className="flex flex-wrap gap-x-4 gap-y-1">
            <span>Open: <span className="font-mono text-foreground">${position.openPrice.toFixed(2)}</span></span>
            <span>Close: <span className="font-mono text-foreground">${position.closePrice.toFixed(2)}</span> at {time(position.closeAt)}</span>
            {position.expires && <span>Expires: {longDate(position.expires)}</span>}
          </p>
          <p className="text-xs text-card-sub">Open: {opened}</p>
        </div>
        <p className={cn('font-mono text-2xl font-semibold', won ? 'text-primary' : 'text-destructive')}>
          {fmtSignedMoney(position.pnl)} <span className="text-sm">({won ? '+' : ''}{position.pnlPct.toFixed(2)}%)</span>
        </p>
      </div>
    </section>
  );
}

function OrderRow({ order }: { order: SignalOrder }) {
  const filled = order.status === 'FILLED';
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 rounded-[14px] bg-hover p-3.5">
      <div className="min-w-0">
        <p className="text-sm font-semibold">{order.action}</p>
        <p className="text-xs text-muted-foreground">{order.quantity}x {nameOf(order.symbol)} · {order.account}</p>
      </div>
      <div className="md:text-right">
        <p className="flex items-center gap-2 md:justify-end">
          <span className="font-mono text-sm font-semibold">${order.price.toFixed(2)}</span>
          <span className={cn('rounded-md px-2 py-0.5 text-micro font-bold tracking-[0.06em]', filled ? 'bg-[rgba(62,215,140,0.12)] text-primary' : 'bg-[rgba(251,113,133,0.12)] text-destructive')}>{order.status}</span>
        </p>
        <p className="mt-1 font-mono text-xs text-card-sub">{filled && `Filled at $${order.price.toFixed(2)} · `}{convertUTCtoEastern(order.at, 'MM/dd hh:mm a', false)}</p>
      </div>
      {order.note && <p className="w-full text-xs text-destructive">{order.note}</p>}
    </div>
  );
}

function Orders({ order, closes }: { order: SignalOrder; closes: boolean }) {
  if (!closes) return <section className="space-y-2" aria-label="Orders"><h3 className={LABEL}>Orders</h3><OrderRow order={order} /></section>;
  return (
    <section className="space-y-3 rounded-[18px] bg-elevated p-4" aria-label="Order details">
      <div className="flex items-center justify-between">
        <h3 className="text-[13px] font-bold">Order Details</h3>
        <span className="rounded-md bg-chip px-2 py-0.5 text-micro font-bold tracking-[0.06em] text-muted-foreground">CLOSED</span>
      </div>
      <p className="text-sm text-muted-foreground">Position closed by this signal — the order below filled and the position is no longer open.</p>
      <p className="font-mono text-xs text-card-sub">Closed {order.quantity}x · Fill ${order.price.toFixed(2)} · At {time(order.at)}</p>
      <OrderRow order={order} />
    </section>
  );
}

/** What one signal did: the outcome, the stock and option charts, the trade, its order and the options chain. */
export function SignalView({ signal, onOpenRelated }: { signal: FlowSignal; onOpenRelated: (related: NonNullable<FlowSignal['related']>) => void }) {
  const { order, position, chain, related } = signal;
  const executions = related ? [{ time: Math.floor(Date.parse(related.created_at) / 1000), side: related.action, label: related.action.toUpperCase() }] : [];
  return (
    <div className="space-y-4">
      <SignalOutcomeLine outcome={signal.outcome} />
      <p className="rounded-[14px] bg-elevated px-4 py-3 text-sm text-muted-foreground">{signal.comment}</p>
      {related && <Related related={related} onOpen={() => onOpenRelated(related)} />}
      <div className="h-[360px] overflow-hidden rounded-[18px] bg-[#0F0F0F]">
        <PriceChart
          key={signal.id} ticker={signal.ticker} executions={executions} dateAnchor={dayOf(signal.created_at)}
          notificationTime={signal.created_at} notificationAction={signal.action} stopPrice={signal.stop ?? undefined}
        />
      </div>
      {position && position.kind !== 'stock' && <OptionPrice key={`option-${signal.id}`} position={position} />}
      {position && <Position ticker={signal.ticker} position={position} />}
      {order && <Orders order={order} closes={signal.event === 'exit'} />}
      {chain && (
        <section className="space-y-2" aria-label="Options chain">
          <h3 className={LABEL}>Options chain <span className="font-mono font-medium normal-case tracking-normal">at {time(chain.at)}</span></h3>
          <OptionsChain options={chain.options} orderSymbols={chain.picked} asOf={new Date(chain.at)} onOptionSelect={() => {}} />
        </section>
      )}
      {!order && <p className="rounded-[14px] bg-elevated px-4 py-3 text-sm text-muted-foreground">This signal placed no order, so there is no position or P&amp;L to show.</p>}
    </div>
  );
}
