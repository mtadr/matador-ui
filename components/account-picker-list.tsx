"use client"

import { type ReactNode, useMemo, useState } from "react"
import { Check, Search } from "lucide-react"
import { cn } from "@/lib/utils"
import { generateAccountColor } from "@/utils/account-utils"
import type { AccountActivity } from "@/lib/kit/order-types"
import {
  type AccountKindFilter,
  accountName,
  accountTail,
  activityLabel,
  isInUse,
  isLiveAccount,
  matchesKind,
  matchesQuery,
  newestFirst,
} from "@/utils/account-activity"

interface Props {
  accounts: AccountActivity[]
  isSelected: (accountNumber: string) => boolean
  onToggle: (accountNumber: string) => void
  /** Checkbox squares for a set, radio dots for a single pick. */
  selection: "multiple" | "single"
  /** The filter to start on; changing it (a rule's mode) re-applies it. */
  defaultFilter?: AccountKindFilter
  disabled?: boolean
  ariaLabel: string
  toolbarStart?: ReactNode
  beforeList?: ReactNode
  /** Option grid columns; the default suits a full-width form, a 400 px sheet passes one column. */
  gridClassName?: string
  emptyText?: string
}

const SEARCH_MIN_ACCOUNTS = 12

export function AccountPickerList({
  accounts,
  isSelected,
  onToggle,
  selection,
  defaultFilter = "all",
  disabled,
  ariaLabel,
  toolbarStart,
  beforeList,
  gridClassName = "sm:grid-cols-2 lg:grid-cols-3",
  emptyText = "No linked accounts — finish onboarding to pick an account.",
}: Props) {
  const [filter, setFilter] = useState<AccountKindFilter>(defaultFilter)
  const [seenDefault, setSeenDefault] = useState(defaultFilter)
  if (seenDefault !== defaultFilter) {
    setSeenDefault(defaultFilter)
    setFilter(defaultFilter)
  }
  const [query, setQuery] = useState("")
  const [showIdle, setShowIdle] = useState(false)
  const [now] = useState(() => Date.now())

  // Colour by position in the full list, so filtering never recolours an account.
  const colorOf = useMemo(() => accountColors(accounts), [accounts])

  const liveCount = accounts.filter(isLiveAccount).length
  const paperCount = accounts.length - liveCount
  const searching = query.trim() !== ""
  const visible = accounts.filter((a) => matchesKind(a, filter) && matchesQuery(a, query))
  const live = visible.filter(isLiveAccount).sort((a, b) => Number(isInUse(b, now)) - Number(isInUse(a, now)))
  const paper = visible.filter((a) => !isLiveAccount(a)).sort(newestFirst)
  const paperInUse = searching ? paper : paper.filter((a) => isInUse(a, now))
  const paperIdle = searching ? [] : paper.filter((a) => !isInUse(a, now))
  const idleShown = showIdle ? paperIdle : paperIdle.filter((a) => isSelected(a.account_number))
  const idleHidden = paperIdle.length - idleShown.length

  const option = (acct: AccountActivity) => (
    <AccountOption
      key={acct.account_number}
      acct={acct}
      on={isSelected(acct.account_number)}
      single={selection === "single"}
      color={colorOf.get(acct.account_number)}
      activity={activityLabel(acct, now)}
      disabled={disabled}
      onToggle={() => onToggle(acct.account_number)}
    />
  )
  const group = (label: string, count: number, children: ReactNode, hint?: string) => (
    <OptionGroup label={label} count={count} hint={hint} gridClassName={gridClassName}>
      {children}
    </OptionGroup>
  )

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-1.5">
        {toolbarStart}
        {liveCount > 0 && paperCount > 0 && (
          <KindFilter value={filter} onChange={setFilter} counts={{ all: accounts.length, live: liveCount, paper: paperCount }} />
        )}
        {accounts.length >= SEARCH_MIN_ACCOUNTS && (
          <label className="flex h-8 min-w-[160px] flex-1 items-center gap-1.5 rounded-[10px] bg-input px-2.5">
            <Search className="h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Find by name or number"
              aria-label="Find an account"
              className="h-full min-w-0 flex-1 bg-transparent p-0 text-xs text-foreground placeholder:text-muted-foreground focus:outline-none"
            />
          </label>
        )}
      </div>

      {beforeList}

      <div role="group" aria-label={ariaLabel} className="max-h-[min(440px,55vh)] space-y-3 overflow-y-auto pr-1">
        {live.length > 0 && group("Live", live.length, live.map(option))}
        {paperInUse.length > 0 && group(searching ? "Paper" : "Paper · in use", paperInUse.length, paperInUse.map(option))}
        {paperIdle.length > 0 &&
          group(
            "Paper · idle",
            paperIdle.length,
            <>
              {idleShown.map(option)}
              {idleHidden > 0 && (
                <button
                  type="button"
                  onClick={() => setShowIdle(true)}
                  className="rounded-[10px] bg-chip px-2.5 py-2 text-left text-xs text-muted-foreground transition-colors hover:bg-hover hover:text-foreground"
                >
                  Show {idleHidden} idle
                </button>
              )}
            </>,
            "no trades in 7 days"
          )}
        {accounts.length === 0 && <p className="text-[11px] text-muted-foreground">{emptyText}</p>}
        {accounts.length > 0 && visible.length === 0 && (
          <p className="text-[11px] text-muted-foreground">
            {searching ? `No ${filter === "all" ? "" : `${filter} `}accounts match “${query.trim()}”.` : `No ${filter} accounts.`}
          </p>
        )}
      </div>
    </div>
  )
}

/** Each account's dot colour, keyed by its place in the full list. */
export function accountColors(accounts: Pick<AccountActivity, "account_number">[]): Map<string, string> {
  return new Map(accounts.map((a, i) => [a.account_number, generateAccountColor(a.account_number, i)]))
}

function KindFilter({
  value,
  onChange,
  counts,
}: {
  value: AccountKindFilter
  onChange: (next: AccountKindFilter) => void
  counts: Record<AccountKindFilter, number>
}) {
  return (
    <div className="flex items-center rounded-[10px] bg-input p-0.5" role="group" aria-label="Show accounts">
      {(["all", "live", "paper"] as const).map((k) => (
        <button
          key={k}
          type="button"
          aria-pressed={value === k}
          onClick={() => onChange(k)}
          className={cn(
            "rounded-lg px-2 py-1 text-[11px] font-medium capitalize transition-colors",
            value === k ? "bg-chip text-foreground" : "text-muted-foreground hover:text-foreground"
          )}
        >
          {k} <span className="font-mono opacity-60">{counts[k]}</span>
        </button>
      ))}
    </div>
  )
}

function OptionGroup({
  label,
  count,
  hint,
  gridClassName,
  children,
}: {
  label: string
  count: number
  hint?: string
  gridClassName: string
  children: ReactNode
}) {
  return (
    <div className="space-y-1.5">
      <div className="flex items-baseline gap-2 px-0.5">
        <span className="text-[10.5px] font-bold uppercase tracking-[0.08em] text-card-sub">{label}</span>
        <span className="font-mono text-[10.5px] text-card-sub">{count}</span>
        {hint && <span className="text-[10.5px] text-card-sub">· {hint}</span>}
      </div>
      <div className={cn("grid gap-1.5", gridClassName)}>{children}</div>
    </div>
  )
}

function AccountOption({
  acct,
  on,
  single,
  color,
  activity,
  disabled,
  onToggle,
}: {
  acct: AccountActivity
  on: boolean
  single: boolean
  color: string | undefined
  activity: string
  disabled?: boolean
  onToggle: () => void
}) {
  const name = accountName(acct)
  return (
    <button
      type="button"
      aria-pressed={on}
      disabled={disabled}
      onClick={onToggle}
      title={name ? `${name} — ${acct.account_number}` : acct.account_number}
      className={cn(
        "flex w-full min-w-0 items-center gap-2.5 rounded-[10px] px-2.5 py-2 text-left transition-colors disabled:opacity-50",
        on ? "bg-[rgba(62,215,140,0.12)]" : "bg-chip hover:bg-hover"
      )}
    >
      <span
        aria-hidden="true"
        className={cn(
          "flex h-4 w-4 shrink-0 items-center justify-center",
          single ? "rounded-full" : "rounded-[5px]",
          on ? "bg-primary text-primary-foreground" : "bg-input"
        )}
      >
        {on && (single ? <span className="h-1.5 w-1.5 rounded-full bg-primary-foreground" /> : <Check className="h-3 w-3" strokeWidth={3} />)}
      </span>
      <span aria-hidden="true" className="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: color }} />
      <span className="min-w-0 flex-1">
        <span className={cn("block truncate text-[12.5px]", on ? "text-foreground" : "text-foreground/90")}>
          {name ?? acct.account_number}
        </span>
        <span className="flex min-w-0 items-center gap-1.5 font-mono text-[11px] text-muted-foreground">
          <span className="shrink-0 tabular-nums">{accountTail(acct.account_number)}</span>
          <span aria-hidden="true">·</span>
          <span className={cn("truncate", activity === "idle" && "opacity-60")}>{activity}</span>
        </span>
      </span>
    </button>
  )
}
