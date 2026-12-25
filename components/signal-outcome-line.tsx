"use client"

import React from "react"
import type { SignalOutcome, SignalOutcomeTone } from "@/lib/kit/signals"

/** Tint fills, the same recipes the order badges below the line use. */
const TONE_CLASS: Record<SignalOutcomeTone, string> = {
  green: "bg-[rgba(62,215,140,0.12)] text-primary",
  amber: "bg-[rgba(234,179,8,0.12)] text-accent-amber",
  blue: "bg-[rgba(96,165,250,0.12)] text-accent-blue",
  muted: "bg-chip text-muted-foreground",
  red: "bg-[rgba(251,113,133,0.12)] text-destructive",
}

interface SignalOutcomeLineProps {
  outcome: SignalOutcome | null
  /** Orders or the audit trail are still loading — show a quiet placeholder. */
  loading?: boolean
}

/**
 * One line that says what happened to a signal: a tint chip ("Filled",
 * "Resting", "Skipped", "Not traded", "Failed") and a sentence with the
 * reason.
 * The full record is behind the header's Audit log button, the only one on the
 * page.
 */
export function SignalOutcomeLine({ outcome, loading = false }: SignalOutcomeLineProps) {
  if (loading || !outcome) {
    return (
      <div
        className="flex items-center gap-2 min-h-[28px]"
        role="status"
        aria-live="polite"
        aria-busy="true"
      >
        <span className="h-5 w-16 rounded-md bg-chip animate-pulse" aria-hidden="true" />
        <span className="text-sm text-card-sub">Checking what happened to this signal…</span>
      </div>
    )
  }

  return (
    <div
      className="flex flex-wrap items-center gap-x-2 gap-y-1 min-h-[28px]"
      data-outcome={outcome.kind}
    >
      <span
        className={`shrink-0 px-2 py-0.5 rounded-md text-micro font-bold tracking-[0.06em] uppercase ${TONE_CLASS[outcome.tone]}`}
      >
        {outcome.label}
      </span>
      <span
        className="text-sm text-muted-foreground min-w-0 break-words"
        title={outcome.reason ?? undefined}
      >
        {outcome.detail}
      </span>
    </div>
  )
}
