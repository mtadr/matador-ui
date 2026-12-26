"use client"

import type { WatchdogMode } from "@/lib/kit/order-types"
import { cn } from "@/lib/utils"

/**
 * Paper / Live / Both — which entry signals a check reads.
 */

const OPTIONS: Array<{ value: WatchdogMode; label: string; hint: string }> = [
  { value: "paper", label: "Paper", hint: "Paper-account signals only" },
  { value: "live", label: "Live", hint: "Live-account signals only — real accounts" },
  { value: "both", label: "Both", hint: "Every entry signal, paper and live" },
]

const SELECTED_CLASS: Record<WatchdogMode, string> = {
  paper: "bg-[rgba(96,165,250,0.16)] text-accent-blue",
  live: "bg-[rgba(62,215,140,0.16)] text-primary",
  both: "bg-[rgba(234,179,8,0.16)] text-accent-amber",
}

/** The line under the control: what the chosen mode covers, and what an enforced rule does there. */
export function checkModeHint(mode: WatchdogMode, enforced?: boolean): string {
  if (mode === "paper") return "Paper-account signals only. Switch to Live or Both to cover real accounts."
  if (enforced) return "Real accounts: this rule skips live entries that match."
  return "Real-account signals. Rules that advise only watch them; rules that block skip live entries."
}

interface Props {
  value: WatchdogMode
  onChange: (next: WatchdogMode) => void
  disabled?: boolean
  /** The radiogroup's accessible name; the default fits the create form. */
  ariaLabel?: string
  /** The rule being built is (or would be) enforced — sharpens the live hint. */
  enforced?: boolean
}

export function CheckModeSelect({ value, onChange, disabled, ariaLabel, enforced }: Props) {
  const touchesLive = value !== "paper"
  return (
    <div className="space-y-1.5">
      <div
        className="inline-flex rounded-xl bg-background p-1"
        role="radiogroup"
        aria-label={ariaLabel ?? "Signal modes this check observes"}
      >
        {OPTIONS.map((opt) => {
          const on = value === opt.value
          return (
            <button
              key={opt.value}
              type="button"
              role="radio"
              aria-checked={on}
              title={opt.hint}
              disabled={disabled}
              onClick={() => onChange(opt.value)}
              className={cn(
                "h-7 rounded-[10px] px-2.5 text-xs font-semibold transition-colors disabled:opacity-50",
                on ? SELECTED_CLASS[opt.value] : "text-muted-foreground hover:text-foreground",
              )}
            >
              {opt.label}
            </button>
          )
        })}
      </div>
      <p className={cn("text-[11px]", touchesLive ? "text-accent-amber" : "text-muted-foreground")}>
        {checkModeHint(value, enforced)}
      </p>
    </div>
  )
}
