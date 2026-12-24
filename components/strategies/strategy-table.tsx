"use client"

import { Hash } from "lucide-react"
import { AccountTag, ModeChip, RowCard, RowSwitch, StatusChip } from "@/components/strategies/section-ui"
import {
  contractCell,
  sizeCell,
  stopCell,
  symbolsCell,
  targetCell,
  trailCell,
  windowCell,
  type StrategyGroup,
  type StrategyView,
} from "@/components/strategies/strategy-model"
import { NO_CHANNEL_MESSAGE, SIGNAL_OWNED_ACTIVE_MESSAGE } from "@/lib/strategyChannelCopy"
import { cn } from "@/lib/utils"

/** One template for the header and every row, so columns line up down the page. */
const GRID =
  "md:grid md:grid-cols-[minmax(190px,1.5fr)_minmax(0,1fr)_minmax(0,1.15fr)_minmax(0,0.75fr)_minmax(0,1fr)_minmax(0,0.7fr)_minmax(0,1.05fr)_minmax(0,1fr)_48px] md:gap-4"

const COLUMNS = ["Strategy", "Symbols", "Contract", "Size", "Stop / target", "Trail", "Window", "Account"]

interface StrategyTableProps {
  groups: StrategyGroup[]
  accountColor: (account: string) => string
  /** The account a strategy lands in when it names none: its only channel's. */
  channelAccount: (code: string) => string | null
  togglingIds: string[]
  /** A signal's own strategy: its switch is the leg's, in Automation → Signals. */
  signalOwned: (strategy: StrategyView) => boolean
  onEdit: (strategy: StrategyView) => void
  onToggle: (strategy: StrategyView) => void
}

function Cell({ children, className }: { children: React.ReactNode; className?: string }) {
  return <span className={cn("min-w-0 truncate font-mono text-xs", className)}>{children}</span>
}

function StrategyLine({
  strategy: s,
  account,
  accountColor,
  toggling,
  signalOwned,
  onEdit,
  onToggle,
}: {
  strategy: StrategyView
  account: string | null
  accountColor: StrategyTableProps["accountColor"]
  toggling: boolean
  signalOwned: boolean
  onEdit: () => void
  onToggle: () => void
}) {
  const noChannel = (s.channelMatch ?? []).length === 0
  const cellTone = s.active ? "text-[#c9d0d6]" : "text-card-sub"
  const window = windowCell(s)
  return (
    <RowCard className={cn(GRID, "flex flex-wrap items-center gap-x-3 gap-y-1 py-1.5 pl-4 pr-1 md:min-h-14")}>
      <button
        type="button"
        onClick={onEdit}
        className="flex min-w-0 flex-1 items-center gap-2 rounded-lg py-1.5 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring md:flex-none"
        aria-label={`Edit ${s.name}`}
      >
        <span className={cn("truncate text-[14.5px] font-semibold", s.active ? "text-foreground" : "text-card-sub")}>{s.name}</span>
        <ModeChip mode={s.mode} dim={!s.active} />
        {signalOwned && (
          <span title={SIGNAL_OWNED_ACTIVE_MESSAGE} className="shrink-0 rounded-[7px] bg-chip px-[7px] py-[2px] text-[11px] font-semibold text-muted-foreground">
            Signal
          </span>
        )}
      </button>
      <span className="order-last flex w-full flex-wrap gap-x-3 gap-y-0.5 pb-1.5 md:contents">
        <Cell className={cn("font-sans text-[13px]", cellTone)}>{symbolsCell(s)}</Cell>
        <Cell className={cellTone}>{contractCell(s)}</Cell>
        <Cell className={cellTone}>{sizeCell(s)}</Cell>
        <Cell className={cn(!s.active && "opacity-60")}>
          <span className="text-destructive">{stopCell(s)}</span>
          <span className="text-[#5c666f]"> / </span>
          <span className="text-primary">{targetCell(s)}</span>
        </Cell>
        <Cell className={cn(cellTone, !s.trail && "max-md:hidden")}>{trailCell(s)}</Cell>
        <span className={cn("flex min-w-0 items-baseline gap-1.5 md:flex-col md:gap-0", cellTone)}>
          <Cell>{window.label}</Cell>
          {window.hardClose && <span className="text-[11px] text-card-sub">hard close</span>}
        </span>
        {account ? (
          <AccountTag account={account} color={accountColor(account)} dim={!s.active} />
        ) : (
          <span className="text-xs text-card-sub">channel default</span>
        )}
      </span>
      <span className="md:justify-self-end" title={signalOwned ? SIGNAL_OWNED_ACTIVE_MESSAGE : noChannel && !s.active ? NO_CHANNEL_MESSAGE : undefined}>
        <RowSwitch checked={s.active} onCheckedChange={onToggle} disabled={toggling || signalOwned || (noChannel && !s.active)} label={s.name} />
      </span>
    </RowCard>
  )
}

/**
 * Strategies grouped under the channels they listen to, specs in columns.
 * Below md each row folds to a name line and a wrapped spec line.
 */
export function StrategyTable({ groups, accountColor, channelAccount, togglingIds, signalOwned, onEdit, onToggle }: StrategyTableProps) {
  return (
    <div className="space-y-5">
      <div aria-hidden="true" className={cn(GRID, "hidden px-4 pr-1 text-[11px] font-bold uppercase tracking-[0.08em] text-card-sub md:grid")}>
        {COLUMNS.map((c) => <span key={c}>{c}</span>)}
        <span />
      </div>
      {groups.map((g) => {
        const on = g.strategies.filter((s) => s.active).length
        const off = g.strategies.length - on
        const noChannel = g.codes.length === 0
        return (
          <section key={g.key} className="space-y-1.5" aria-label={`${g.label} strategies`}>
            <div className="flex flex-wrap items-center gap-2.5 px-1">
              <Hash className={cn("h-3.5 w-3.5", noChannel ? "text-accent-amber" : "text-card-sub")} aria-hidden="true" />
              <h3 className={cn("text-sm font-bold", noChannel ? "text-muted-foreground" : "text-foreground")}>{g.label}</h3>
              <span className="font-mono text-[11.5px] text-card-sub">
                {[on && `${on} on`, off && `${off} off`].filter(Boolean).join(" · ")}
              </span>
              {noChannel && <StatusChip tone="warn">Pick a channel to turn these on</StatusChip>}
            </div>
            {g.strategies.map((s) => (
              <StrategyLine
                key={s.id}
                strategy={s}
                account={s.accountNumber || (g.codes.length === 1 ? channelAccount(g.codes[0]) : null)}
                accountColor={accountColor}
                toggling={togglingIds.includes(s.id)}
                onEdit={() => onEdit(s)}
                signalOwned={signalOwned(s)}
                onToggle={() => onToggle(s)}
              />
            ))}
          </section>
        )
      })}
    </div>
  )
}
