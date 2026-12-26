"use client"

import { Check, ChevronRight, Loader2, ShieldAlert } from "lucide-react"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"

export interface GalleryTab<T extends string> {
  value: T
  label: string
  blurb: string
}

/** One exclusive choice, so it announces like the mode strip below it. */
export function TierTabs<T extends string>({
  tabs,
  value,
  onChange,
}: {
  tabs: GalleryTab<T>[]
  value: T
  onChange: (next: T) => void
}) {
  return (
    <div className="inline-flex max-w-full flex-wrap rounded-xl bg-background p-1" role="radiogroup" aria-label="Template tier">
      {tabs.map((t) => (
        <button
          key={t.value}
          type="button"
          role="radio"
          aria-checked={value === t.value}
          onClick={() => onChange(t.value)}
          className={cn(
            "h-8 rounded-[10px] px-3 text-xs font-semibold transition-colors",
            value === t.value ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground",
          )}
        >
          {t.label}
        </button>
      ))}
    </div>
  )
}

/** The Apply control's four faces: applied, armed, in flight, ready. */
export function ApplyButton({
  applied,
  armed,
  inFlight,
  busy,
  label,
  armedLabel,
  onClick,
}: {
  applied: boolean
  armed: boolean
  inFlight: boolean
  busy: boolean
  label: string
  /** What the confirming click will do, in words. */
  armedLabel: string
  onClick: () => void
}) {
  if (applied) {
    return (
      <Button variant="secondary" size="sm" disabled className="h-8 text-xs" aria-label="Already applied">
        <Check className="h-3.5 w-3.5" />
        Applied
      </Button>
    )
  }
  // aria-live stays on the button permanently so the swap to the armed label
  // is announced — a region that appears in the same render as its change
  // announces nothing. When armed it takes the whole row so the long label
  // never pushes past a narrow card.
  return (
    <Button
      size="sm"
      onClick={onClick}
      disabled={busy}
      className={cn(
        "h-8 text-xs",
        armed && "basis-full bg-[rgba(234,179,8,0.16)] text-accent-amber hover:bg-[rgba(234,179,8,0.24)]",
      )}
      aria-live="polite"
    >
      {inFlight ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : armed ? <ShieldAlert className="h-3.5 w-3.5" /> : null}
      {armed ? armedLabel : label}
    </Button>
  )
}

export function WhyDisclosure({ text }: { text: string }) {
  return (
    <details className="group">
      <summary className="flex cursor-pointer list-none items-center gap-1 text-[11.5px] font-semibold text-muted-foreground hover:text-foreground [&::-webkit-details-marker]:hidden">
        <ChevronRight className="h-3.5 w-3.5 transition-transform group-open:rotate-90" aria-hidden="true" />
        Why
      </summary>
      <p className="mt-1.5 text-[11px] leading-snug text-muted-foreground">{text}</p>
    </details>
  )
}
