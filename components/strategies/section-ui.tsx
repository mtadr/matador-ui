"use client"

import type { ReactNode } from "react"
import { AlertTriangle, Lock, RefreshCw } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Switch } from "@/components/ui/switch"
import { cn } from "@/lib/utils"

/** "3 on · 1 off" — the off half is dropped when zero. */
export function countLabel(on: number, off: number, offWord = "off"): string {
  return off > 0 ? `${on} on · ${off} ${offWord}` : `${on} on`
}

export function CountChip({ children }: { children: ReactNode }) {
  return (
    <span className="rounded-lg bg-hover px-2 py-0.5 font-mono text-[11.5px] font-medium text-muted-foreground">
      {children}
    </span>
  )
}

interface SectionHeaderProps {
  title: string
  count?: ReactNode
  /** One line: what this tab does. Detail belongs in Docs. */
  description: string
  /** Optional short facts or a legend under the description. */
  notes?: ReactNode
  actions?: ReactNode
}

export function SectionHeader({ title, count, description, notes, actions }: SectionHeaderProps) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-3">
      <div className="min-w-0 flex-1 basis-72 space-y-1.5">
        <div className="flex items-center gap-2.5">
          <h2 className="text-[22px] font-bold tracking-[-0.01em] text-foreground">{title}</h2>
          {count !== undefined && <CountChip>{count}</CountChip>}
        </div>
        <p className="text-[13.5px] text-muted-foreground">{description}</p>
        {notes && <div className="flex flex-wrap items-center gap-x-3.5 gap-y-1.5 text-xs text-card-sub">{notes}</div>}
      </div>
      {actions && <div className="flex max-w-full flex-wrap items-center gap-1">{actions}</div>}
    </div>
  )
}

/** Small uppercase label over a group of rows, with an optional hint on the right. */
export function GroupLabel({ children, hint }: { children: ReactNode; hint?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-baseline justify-between gap-2 px-1">
      <h3 className="text-[11.5px] font-bold uppercase tracking-[0.08em] text-card-sub">{children}</h3>
      {hint && <span className="text-xs text-card-sub">{hint}</span>}
    </div>
  )
}

/** The card every list row sits on. */
export function RowCard({ className, children }: { className?: string; children: ReactNode }) {
  return <div className={cn("rounded-2xl bg-panel", className)}>{children}</div>
}

interface RowSwitchProps {
  checked: boolean
  onCheckedChange: () => void
  disabled?: boolean
  /** Names what is switched, e.g. "Main channel". */
  label: string
}

/** The on/off control at the end of a row — always a switch, never a power icon. */
export function RowSwitch({ checked, onCheckedChange, disabled, label }: RowSwitchProps) {
  return (
    <span className="flex h-11 w-12 shrink-0 items-center justify-center">
      <Switch
        checked={checked}
        onCheckedChange={onCheckedChange}
        disabled={disabled}
        aria-label={`${label} ${checked ? "on" : "off"}`}
        className="h-5 w-9"
      />
    </span>
  )
}

export type ModeChipMode = "paper" | "live" | "both" | "live-blocked"

const MODE_CLASS = {
  paper: "bg-[rgba(96,165,250,0.12)] text-accent-blue",
  live: "bg-[rgba(62,215,140,0.12)] text-primary",
} as const

function ModePill({ tone, children, dim }: { tone: "paper" | "live"; children: ReactNode; dim?: boolean }) {
  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center rounded-[7px] px-1.5 py-0.5 text-meta font-bold tracking-[0.07em]",
        MODE_CLASS[tone],
        dim && "opacity-50"
      )}
    >
      {children}
    </span>
  )
}

/**
 * Paper vs live, one meaning everywhere: blue PAPER, green LIVE. "both" is the
 * two side by side; "live-blocked" is a live strategy a channel refuses.
 */
export function ModeChip({ mode, dim, title }: { mode: ModeChipMode; dim?: boolean; title?: string }) {
  if (mode === "live-blocked") {
    return (
      <span
        title={title}
        className={cn(
          "inline-flex shrink-0 items-center gap-1 rounded-[7px] bg-chip px-1.5 py-0.5 text-meta font-bold tracking-[0.07em] text-muted-foreground",
          dim && "opacity-50"
        )}
      >
        <Lock className="h-2.5 w-2.5" aria-hidden="true" />
        LIVE BLOCKED
      </span>
    )
  }
  if (mode === "both") {
    return (
      <span className="inline-flex shrink-0 gap-1" title={title}>
        <ModePill tone="paper" dim={dim}>PAPER</ModePill>
        <ModePill tone="live" dim={dim}>LIVE</ModePill>
      </span>
    )
  }
  return (
    <span className="inline-flex shrink-0" title={title}>
      <ModePill tone={mode} dim={dim}>{mode === "live" ? "LIVE" : "PAPER"}</ModePill>
    </span>
  )
}

const STATUS_CLASS = {
  warn: "bg-[rgba(234,179,8,0.12)] text-accent-amber",
  block: "bg-[rgba(251,113,133,0.12)] text-destructive",
  neutral: "bg-chip text-muted-foreground",
} as const

/** Amber needs a look, red stops something, grey is neutral. */
export function StatusChip({
  tone,
  children,
  icon,
  title,
}: {
  tone: keyof typeof STATUS_CLASS
  children: ReactNode
  icon?: boolean
  title?: string
}) {
  return (
    <span
      title={title}
      className={cn(
        "inline-flex shrink-0 items-center gap-1 rounded-[7px] px-1.5 py-0.5 text-[11px] font-semibold",
        STATUS_CLASS[tone]
      )}
    >
      {icon && tone === "warn" && <AlertTriangle className="h-3 w-3" aria-hidden="true" />}
      {children}
    </span>
  )
}

/** A neutral fact about scope: "Options", "All accounts", a strategy name. */
export function ScopeChip({ children, strong }: { children: ReactNode; strong?: boolean }) {
  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center rounded-lg bg-hover px-2 py-0.5 text-xs font-medium",
        strong ? "text-[#c9d0d6]" : "text-muted-foreground"
      )}
    >
      {children}
    </span>
  )
}

/** An account: colour dot + number in mono. */
export function AccountTag({ account, color, dim }: { account: string; color?: string | null; dim?: boolean }) {
  return (
    <span className={cn("inline-flex shrink-0 items-center gap-1.5 font-mono text-xs text-muted-foreground", dim && "opacity-60")}>
      {color && <span className="h-[7px] w-[7px] shrink-0 rounded-full" style={{ backgroundColor: color }} aria-hidden="true" />}
      {account}
    </span>
  )
}

export function EmptyState({ icon, title, body, action }: { icon?: ReactNode; title: string; body?: string; action?: ReactNode }) {
  return (
    <div className="rounded-2xl bg-panel px-6 py-10 text-center">
      {icon && <div className="mb-3 flex justify-center text-muted-foreground/50">{icon}</div>}
      <p className="text-sm font-semibold text-foreground">{title}</p>
      {body && <p className="mx-auto mt-1 max-w-md text-[12.5px] text-muted-foreground">{body}</p>}
      {action && <div className="mt-4 flex justify-center">{action}</div>}
    </div>
  )
}

export function ErrorState({ title, message, onRetry }: { title: string; message?: string | null; onRetry?: () => void }) {
  return (
    <div className="rounded-2xl bg-[rgba(251,113,133,0.08)] p-4" role="alert">
      <p className="text-sm font-semibold text-destructive">{title}</p>
      {message && <p className="mt-1 text-xs text-muted-foreground">{message}</p>}
      {onRetry && (
        <Button onClick={onRetry} variant="outline" size="sm" className="mt-3">
          <RefreshCw className="h-3.5 w-3.5" />
          Retry
        </Button>
      )}
    </div>
  )
}

export function LoadingRows({ count = 3, height = "h-16" }: { count?: number; height?: string }) {
  return (
    <div className="space-y-1.5" aria-busy="true" aria-label="Loading">
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className={cn("animate-pulse rounded-2xl bg-panel", height)} />
      ))}
    </div>
  )
}
