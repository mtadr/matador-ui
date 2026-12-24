"use client"

import { useMemo } from "react"
import { AlertTriangle } from "lucide-react"
import { cn } from "@/lib/utils"
import { Badge } from "@/components/ui/badge"
import { AccountPickerList, accountColors } from "@/components/account-picker-list"
import type { AccountOption, ChannelOption } from "@/hooks/useStrategyTriggerOptions"
import { accountName, accountTail, isLiveAccount } from "@/utils/account-activity"

interface Props {
  accounts: AccountOption[]
  /** '' = inherit the channel's account. */
  value: string
  onChange: (accountNumber: string) => void
  channels: ChannelOption[]
  /** The channels this strategy listens to — they decide the inherited account. */
  channelCodes: string[]
  isLoading: boolean
  loadError: boolean
}

export function StrategyAccountPicker({ accounts, value, onChange, channels, channelCodes, isLoading, loadError }: Props) {
  const inherit = value === ""
  const colorOf = useMemo(() => accountColors(accounts), [accounts])
  const byNumber = useMemo(() => new Map(accounts.map((a) => [a.account_number, a])), [accounts])

  if (isLoading && accounts.length === 0) {
    return <p className="text-[11px] text-muted-foreground">Loading accounts…</p>
  }

  const inheritButton = (
    <button
      type="button"
      aria-pressed={inherit}
      onClick={() => onChange("")}
      title="Trade the account each signal's channel routes to"
      className={cn(
        "rounded-[10px] px-2.5 py-1.5 text-xs transition-colors",
        inherit ? "bg-primary text-primary-foreground" : "bg-chip text-muted-foreground hover:bg-hover hover:text-foreground"
      )}
    >
      Inherit from channel
    </button>
  )

  const inherited = inheritedAccounts(channels, channelCodes)
  const summary = inherit ? (
    <InheritSummary accountNumbers={inherited} byNumber={byNumber} colorOf={colorOf} />
  ) : (
    <p className="flex flex-wrap items-center gap-1.5 text-[11px] text-muted-foreground">
      <span className="font-medium text-foreground">Always trades on</span>
      <AccountTag accountNumber={value} acct={byNumber.get(value)} color={colorOf.get(value)} />
    </p>
  )

  return (
    <div className="space-y-2">
      {loadError && (
        <p className="flex items-start gap-1.5 text-[11px] text-accent-amber">
          <AlertTriangle className="mt-0.5 h-3 w-3 shrink-0" aria-hidden="true" />
          Could not load your accounts — the strategy keeps its current setting. Reopen the sheet to retry.
        </p>
      )}
      <AccountPickerList
        accounts={accounts}
        isSelected={(n) => n === value}
        onToggle={onChange}
        selection="single"
        ariaLabel="Account override"
        gridClassName="grid-cols-1"
        emptyText={loadError ? "No accounts to show." : "No linked accounts — finish onboarding to route by account."}
        toolbarStart={inheritButton}
        beforeList={summary}
      />
    </div>
  )
}

/** The accounts the strategy's channels route to, deduped, in channel order. */
function inheritedAccounts(channels: ChannelOption[], channelCodes: string[]): string[] {
  const out: string[] = []
  for (const code of channelCodes) {
    const n = channels.find((c) => c.code === code)?.account_number
    if (n && !out.includes(n)) out.push(n)
  }
  return out
}

function InheritSummary({
  accountNumbers,
  byNumber,
  colorOf,
}: {
  accountNumbers: string[]
  byNumber: Map<string, AccountOption>
  colorOf: Map<string, string>
}) {
  if (accountNumbers.length === 0) {
    return <p className="text-[11px] text-muted-foreground">Trades the account each signal&apos;s channel routes to.</p>
  }
  return (
    <p className="flex flex-wrap items-center gap-1.5 text-[11px] text-muted-foreground">
      <span>{accountNumbers.length === 1 ? "Its channel trades on" : "Its channels trade on"}</span>
      {accountNumbers.map((n) => (
        <AccountTag key={n} accountNumber={n} acct={byNumber.get(n)} color={colorOf.get(n)} />
      ))}
    </p>
  )
}

function AccountTag({ accountNumber, acct, color }: { accountNumber: string; acct?: AccountOption; color?: string }) {
  if (!acct) {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-lg bg-chip px-2 py-0.5 text-accent-amber">
        <span className="font-mono">{accountTail(accountNumber)}</span> not linked
      </span>
    )
  }
  const name = accountName(acct)
  const live = isLiveAccount(acct)
  return (
    <span className="inline-flex min-w-0 max-w-full items-center gap-1.5 rounded-lg bg-chip px-2 py-0.5">
      <span aria-hidden="true" className="h-1.5 w-1.5 shrink-0 rounded-full" style={{ backgroundColor: color }} />
      <span className="shrink-0 font-mono">{accountTail(accountNumber)}</span>
      {name && <span className="truncate text-foreground/80">{name}</span>}
      <Badge variant={live ? "default" : "blue"} className="shrink-0 px-1.5 py-0 text-micro tracking-[0.06em]">
        {live ? "LIVE" : "PAPER"}
      </Badge>
    </span>
  )
}
