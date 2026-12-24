import type { AccountActivity } from "@/lib/kit/order-types"

/** Names, filters and sorts paper accounts for the account pickers. */

const DAY_MS = 24 * 60 * 60 * 1000

/** An account counts as in use when it traded, holds positions, or was linked within this window. */
export const IN_USE_DAYS = 7

export type AccountKindFilter = "all" | "live" | "paper"

export function isLiveAccount(acct: Pick<AccountActivity, "account_kind">): boolean {
  return acct.account_kind !== "paper"
}

/** "••1-16" — the short handle used in mono text across the app. */
export function accountTail(accountNumber: string): string {
  return `••${accountNumber.slice(-4)}`
}

/** The nickname when it says something; null for a blank one. */
export function accountName(acct: Pick<AccountActivity, "nickname">): string | null {
  const nick = acct.nickname?.trim()
  return nick ? nick : null
}

function daysSince(iso: string | null | undefined, now: number): number | null {
  if (!iso) return null
  const t = Date.parse(iso)
  return Number.isFinite(t) ? Math.max(0, Math.floor((now - t) / DAY_MS)) : null
}

export function isInUse(acct: AccountActivity, now: number = Date.now()): boolean {
  if ((acct.open_positions ?? 0) > 0) return true
  const traded = daysSince(acct.last_trade_at, now)
  if (traded !== null && traded < IN_USE_DAYS) return true
  const linked = daysSince(acct.linked_at, now)
  return linked !== null && linked < IN_USE_DAYS
}

/** "3 open" / "traded today" / "traded 4d ago" / "new" / "idle" — one short fact per account. */
export function activityLabel(acct: AccountActivity, now: number = Date.now()): string {
  const open = acct.open_positions ?? 0
  if (open > 0) return `${open} open`
  const traded = daysSince(acct.last_trade_at, now)
  if (traded !== null) return traded === 0 ? "traded today" : `traded ${traded}d ago`
  const linked = daysSince(acct.linked_at, now)
  if (linked !== null && linked < IN_USE_DAYS) return "new"
  return "idle"
}

export function matchesQuery(acct: AccountActivity, query: string): boolean {
  const q = query.trim().toLowerCase()
  if (!q) return true
  return (
    acct.account_number.toLowerCase().includes(q) ||
    (acct.nickname ?? "").toLowerCase().includes(q)
  )
}

export function matchesKind(acct: AccountActivity, filter: AccountKindFilter): boolean {
  if (filter === "all") return true
  return filter === "live" ? isLiveAccount(acct) : !isLiveAccount(acct)
}

/** The filter a rule's mode implies: a live rule is about live accounts, a paper rule about paper ones. */
export function filterForMode(mode: string | undefined): AccountKindFilter {
  if (mode === "live") return "live"
  if (mode === "paper") return "paper"
  return "all"
}

/**
 * Paper accounts newest first: experiments are created in sequence, so the
 * highest numbers are the ones a trader is most likely writing a rule for.
 */
export function newestFirst(a: AccountActivity, b: AccountActivity): number {
  return b.account_number.localeCompare(a.account_number, undefined, { numeric: true })
}

