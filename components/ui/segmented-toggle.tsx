"use client"

import { cn } from "@/lib/utils"

/**
 * Colour of an option while it is the active one. The design language gives
 * each hue a meaning (green = real/live, blue = paper/simulated), so a lens
 * that switches between those modes must light up in the mode's own colour
 * rather than the brand green of any selected button.
 */
export type SegmentedTone = "green" | "blue" | "neutral"

export interface SegmentedOption<T extends string> {
  value: T
  label: string
  title?: string
  /** Active fill; defaults to the brand green. */
  tone?: SegmentedTone
}

const ACTIVE_TONE_CLASS: Record<SegmentedTone, string> = {
  green: "bg-primary text-primary-foreground",
  // Same tint-fill recipe as the PAPER badge (app-shell AccountPopover, Badge
  // variant "blue") so paper reads as paper everywhere.
  blue: "bg-[rgba(96,165,250,0.14)] text-accent-blue",
  neutral: "bg-chip text-foreground",
}

/**
 * A pill-row single-choice control (the All / Live / Paper look). Generic so
 * every page lens shares one visual instead of drifting copies.
 */
export function SegmentedToggle<T extends string>({
  options,
  value,
  onChange,
  ariaLabel,
  className,
}: {
  options: SegmentedOption<T>[]
  value: T
  onChange: (value: T) => void
  ariaLabel: string
  className?: string
}) {
  return (
    <div
      className={cn("inline-flex items-center bg-panel rounded-xl p-1", className)}
      role="group"
      aria-label={ariaLabel}
    >
      {options.map((opt) => (
        <button
          key={opt.value}
          type="button"
          onClick={() => onChange(opt.value)}
          aria-pressed={value === opt.value}
          title={opt.title}
          className={cn(
            "px-2 sm:px-3.5 py-1.5 max-sm:tap-target sm:min-h-[34px] text-xs sm:text-[12.5px] font-semibold rounded-[10px] transition-colors",
            value === opt.value
              ? ACTIVE_TONE_CLASS[opt.tone ?? "green"]
              : "text-muted-foreground hover:text-foreground"
          )}
        >
          {opt.label}
        </button>
      ))}
    </div>
  )
}
