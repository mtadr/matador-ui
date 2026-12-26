"use client"

import { AlertTriangle } from "lucide-react"
import type { WatchdogMode } from "@/lib/kit/order-types"

const OPTIONS: Array<{ value: WatchdogMode; label: string; hint: string }> = [
  { value: "paper", label: "Paper", hint: "Simulated positions only" },
  { value: "live", label: "Live", hint: "Real positions only" },
  { value: "both", label: "Both", hint: "Paper and real positions" },
]

interface Props {
  value: WatchdogMode
  onChange: (next: WatchdogMode) => void
  /** Stop-moving rules get an extra line about where the stop actually lives. */
  stopVerb?: boolean
  disabled?: boolean
}

export function WatchdogModeSelect({ value, onChange, stopVerb, disabled }: Props) {
  const touchesLive = value === "live" || value === "both"

  return (
    <div className="space-y-1.5">
      <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Positions this watchdog acts on">
        {OPTIONS.map((opt) => {
          const selected = value === opt.value
          const live = opt.value !== "paper"
          return (
            <button
              key={opt.value}
              type="button"
              role="radio"
              aria-checked={selected}
              disabled={disabled}
              title={opt.hint}
              onClick={() => onChange(opt.value)}
              className={`px-2.5 py-1.5 text-xs rounded-[10px] transition-colors disabled:opacity-50 ${
                selected
                  ? live
                    ? "bg-accent-amber text-[#101117]"
                    : "bg-primary text-primary-foreground"
                  : "bg-chip text-muted-foreground hover:bg-hover hover:text-foreground"
              }`}
            >
              {opt.label}
            </button>
          )
        })}
      </div>

      {touchesLive && (
        <div className="flex items-start gap-1.5 rounded-xl bg-[rgba(234,179,8,0.08)] p-2.5">
          <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-accent-amber mt-0.5" aria-hidden="true" />
          <p className="text-[11px] text-accent-amber">
            Sample only: nothing real is closed here. In an app with a broker connected, a live rule closes{" "}
            <strong>real positions</strong> with real money, without asking first.
            {stopVerb && (
              <>
                {" "}
                The stop level is held here, never placed as a resting order at your broker — so it stays off the
                book. When the price crosses it, we exit at market.
              </>
            )}
          </p>
        </div>
      )}
    </div>
  )
}
