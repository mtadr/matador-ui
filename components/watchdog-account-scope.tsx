"use client"

import { useMemo } from "react"
import { AlertTriangle, X } from "lucide-react"
import { cn } from "@/lib/utils"
import { AccountPickerList, accountColors } from "@/components/account-picker-list"
import type { AccountActivity, AccountScope, WatchdogMode } from "@/lib/kit/order-types"
import { accountName, accountTail, filterForMode, isLiveAccount } from "@/utils/account-activity"

interface Props {
  accounts: AccountActivity[]
  value: AccountScope
  onChange: (next: AccountScope) => void
  /** Kinds with a day-scoped block (daily_loss) can only ever name one account. */
  singleOnly?: boolean
  disabled?: boolean
  ariaLabel?: string
  /** The rule's mode — sets the default filter and whether a wide scope is flagged as real money. */
  mode?: WatchdogMode
  /** Offer "All members" (an admin, and a kind that can cover them). */
  allowAllMembers?: boolean
  /** The kind must name its accounts (order_ttl). */
  namedOnly?: boolean
}

const SUMMARY_CHIPS = 6

export function WatchdogAccountScope({ accounts, value, onChange, singleOnly, disabled, ariaLabel, mode, allowAllMembers, namedOnly }: Props) {
  const isAny = value === "any"
  const isAllMembers = value === "all_members"
  const selected = typeof value === "string" ? [] : value

  const colorOf = useMemo(() => accountColors(accounts), [accounts])
  const byNumber = useMemo(() => new Map(accounts.map((a) => [a.account_number, a])), [accounts])

  const toggle = (accountNumber: string) => {
    if (disabled) return
    if (singleOnly) {
      onChange([accountNumber])
      return
    }
    const next = selected.includes(accountNumber)
      ? selected.filter((a) => a !== accountNumber)
      : [...selected, accountNumber]
    // Deselecting the last account would leave the rule covering nothing, which
    // is never what a user means — fall back to all accounts instead of an empty rule.
    onChange(next.length === 0 ? "any" : next)
  }

  const paperSelectedOnLiveRule =
    mode === "live" ? selected.filter((n) => byNumber.get(n) && !isLiveAccount(byNumber.get(n)!)) : []

  // An open rule already on all members keeps its button, so a re-scope is visible.
  const wideButtons = !singleOnly && (
    <div className="flex flex-wrap gap-1.5">
      <WideScopeButton
        label="All accounts"
        title={namedOnly ? "This rule must name the accounts it covers" : "Every account, including ones linked later"}
        pressed={isAny}
        disabled={disabled || namedOnly}
        onClick={() => onChange("any")}
      />
      {(allowAllMembers || isAllMembers) && (
        <WideScopeButton
          label="All members"
          title="Every account of every member, including ones linked later"
          pressed={isAllMembers}
          disabled={disabled || !allowAllMembers}
          onClick={() => onChange("all_members")}
        />
      )}
    </div>
  )

  return (
    <div className="space-y-2">
      <AccountPickerList
        accounts={accounts}
        isSelected={(n) => selected.includes(n)}
        onToggle={toggle}
        selection={singleOnly ? "single" : "multiple"}
        defaultFilter={filterForMode(mode)}
        disabled={disabled}
        ariaLabel={ariaLabel ?? "Accounts this watchdog covers"}
        emptyText="No linked accounts."
        toolbarStart={wideButtons}
        beforeList={
          <>
            <SelectionSummary
              wide={isAllMembers ? "members" : isAny ? "accounts" : null}
              mode={mode}
              namedOnly={namedOnly}
              selected={selected}
              byNumber={byNumber}
              colorOf={colorOf}
              disabled={disabled}
              onRemove={singleOnly ? undefined : toggle}
            />
            {paperSelectedOnLiveRule.length > 0 && (
              <p className="flex items-start gap-1.5 text-[11px] text-accent-amber">
                <AlertTriangle className="mt-0.5 h-3 w-3 shrink-0" aria-hidden="true" />
                {paperSelectedOnLiveRule.length === 1 ? "A paper account is" : `${paperSelectedOnLiveRule.length} paper accounts are`}{" "}
                selected — a live-only rule never acts on paper positions.
              </p>
            )}
          </>
        }
      />

      {singleOnly && (
        <p className="text-[11px] text-muted-foreground">
          This rule blocks entries for a whole trading day, so it covers one account only.
        </p>
      )}
    </div>
  )
}

function WideScopeButton({
  label,
  title,
  pressed,
  disabled,
  onClick,
}: {
  label: string
  title: string
  pressed: boolean
  disabled?: boolean
  onClick: () => void
}) {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      disabled={disabled}
      onClick={onClick}
      title={title}
      className={cn(
        "rounded-[10px] px-2.5 py-1.5 text-xs transition-colors disabled:opacity-50",
        pressed ? "bg-primary text-primary-foreground" : "bg-chip text-muted-foreground hover:bg-hover hover:text-foreground"
      )}
    >
      {label}
    </button>
  )
}

const MODE_ACCOUNTS: Record<WatchdogMode, string> = {
  paper: "paper positions",
  live: "live positions",
  both: "live and paper positions",
}

/** What "All accounts" / "All members" covers, in one line. */
function wideScopeText(wide: "accounts" | "members", mode: WatchdogMode | undefined): string {
  const who = wide === "members" ? "every account of every member" : "every account"
  const what = mode ? `Acts on ${MODE_ACCOUNTS[mode]} in ${who}` : `Covers ${who}`
  return `${what}, including ones ${wide === "members" ? "added" : "you link"} later.`
}

function SelectionSummary({
  wide,
  mode,
  namedOnly,
  selected,
  byNumber,
  colorOf,
  disabled,
  onRemove,
}: {
  wide: "accounts" | "members" | null
  mode?: WatchdogMode
  namedOnly?: boolean
  selected: string[]
  byNumber: Map<string, AccountActivity>
  colorOf: Map<string, string>
  disabled?: boolean
  onRemove?: (accountNumber: string) => void
}) {
  if (wide) {
    const warn = namedOnly || wide === "members" || mode === "live" || mode === "both"
    const text = namedOnly ? "This rule must name its accounts — pick at least one below." : wideScopeText(wide, mode)
    return warn ? (
      <p className="flex items-start gap-1.5 text-[11px] text-accent-amber">
        <AlertTriangle className="mt-0.5 h-3 w-3 shrink-0" aria-hidden="true" />
        {text}
      </p>
    ) : (
      <p className="text-[11px] text-muted-foreground">{text}</p>
    )
  }
  const shown = selected.slice(0, SUMMARY_CHIPS)
  const more = selected.length - shown.length
  return (
    <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-muted-foreground">
      <span className="font-medium text-foreground">{selected.length} selected</span>
      {shown.map((n) => {
        const acct = byNumber.get(n)
        const name = acct ? accountName(acct) : null
        return (
          <span key={n} className="inline-flex max-w-[220px] items-center gap-1.5 rounded-lg bg-chip py-0.5 pl-2 pr-1">
            <span aria-hidden="true" className="h-1.5 w-1.5 shrink-0 rounded-full" style={{ backgroundColor: colorOf.get(n) }} />
            <span className="shrink-0 font-mono">{accountTail(n)}</span>
            {name && <span className="truncate text-foreground/80">{name}</span>}
            {onRemove ? (
              <button
                type="button"
                disabled={disabled}
                onClick={() => onRemove(n)}
                aria-label={`Remove ${name ?? n}`}
                className="rounded p-0.5 hover:bg-hover hover:text-foreground"
              >
                <X className="h-3 w-3" />
              </button>
            ) : (
              <span className="w-1" />
            )}
          </span>
        )
      })}
      {more > 0 && <span>+{more} more</span>}
    </div>
  )
}

