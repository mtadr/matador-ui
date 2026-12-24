"use client"

import * as React from "react"
import Link from "next/link"
import { type LucideIcon } from "lucide-react"
import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import { EmptyStateTape, type TapeAccent } from "@/components/empty-state-tape"

export interface EmptyStateAction {
  label: string
  href?: string
  onClick?: () => void
}

interface EmptyStateProps {
  icon?: LucideIcon
  title: string
  description: string
  action?: EmptyStateAction
  secondaryAction?: EmptyStateAction
  className?: string
  size?: "sm" | "md" | "lg"
  /**
   * "badge" (default) puts the icon in a small disc above the title;
   * "tape" drops the icon and paints a ghosted session chart across the
   * whole panel behind the text — for large empty regions on trade-log
   * pages where a disc reads as a placeholder.
   */
  variant?: "badge" | "tape"
  /** Ink for the tape: green for live surfaces, blue for paper. */
  tapeAccent?: TapeAccent
}

export function EmptyState({
  icon: Icon,
  title,
  description,
  action,
  secondaryAction,
  className,
  size = "md",
  variant = "badge",
  tapeAccent = "live",
}: EmptyStateProps) {
  const padding = size === "sm" ? "py-8 px-4" : size === "lg" ? "py-20 px-6" : "py-12 px-6"
  const iconSize = size === "sm" ? "h-8 w-8" : size === "lg" ? "h-14 w-14" : "h-10 w-10"
  const iconWrapSize = size === "sm" ? "h-12 w-12" : size === "lg" ? "h-20 w-20" : "h-16 w-16"
  const titleSize = size === "sm" ? "text-base" : size === "lg" ? "text-2xl" : "text-lg"

  const tape = variant === "tape"

  return (
    <div
      className={cn(
        "flex flex-col items-center justify-center text-center bg-panel rounded-2xl",
        tape && "relative isolate min-h-[18rem] overflow-hidden",
        padding,
        className
      )}
    >
      {tape && <EmptyStateTape accent={tapeAccent} />}
      {Icon && !tape && (
        <div
          className={cn(
            "mb-4 flex items-center justify-center rounded-full bg-hover",
            iconWrapSize
          )}
        >
          <Icon className={cn("text-muted-foreground", iconSize)} />
        </div>
      )}
      {/* On the tape a soft vignette sits behind the copy so the line never
          runs through the words. */}
      <div
        className={cn(
          "relative flex flex-col items-center",
          tape && "rounded-[3rem] px-10 py-5 bg-[radial-gradient(closest-side,var(--color-panel)_55%,transparent_100%)]"
        )}
      >
        <h3 className={cn("font-semibold tracking-tight text-foreground", titleSize)}>
          {title}
        </h3>
        <p className="mt-2 max-w-md text-sm text-muted-foreground">{description}</p>
      </div>
      {(action || secondaryAction) && (
        <div className="relative mt-6 flex flex-wrap items-center justify-center gap-3">
          {action && <ActionButton action={action} variant="default" />}
          {secondaryAction && (
            <ActionButton action={secondaryAction} variant="outline" />
          )}
        </div>
      )}
    </div>
  )
}

function ActionButton({
  action,
  variant,
}: {
  action: EmptyStateAction
  variant: "default" | "outline"
}) {
  if (action.href) {
    return (
      <Button asChild variant={variant} size="sm">
        <Link href={action.href}>{action.label}</Link>
      </Button>
    )
  }
  return (
    <Button variant={variant} size="sm" onClick={action.onClick}>
      {action.label}
    </Button>
  )
}
