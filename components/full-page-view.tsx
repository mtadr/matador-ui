"use client"

import * as React from "react"
import { ChevronLeft } from "lucide-react"
import { SampleDataLabel } from "@/components/kit/sample-data-label"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"

// Ref-counted body scroll lock. `overflow: hidden` on <body> alone is not
// enough on iOS Safari — the document behind the fixed overlay keeps
// touch-scrolling, which reads as a second scrollbar that scrolls nothing.
// Pinning the body with position: fixed is the approach iOS actually honors;
// the count keeps overlapping views from unlocking each other.
let bodyScrollLocks = 0
let savedScrollY = 0
const lockSubscribers = new Set<() => void>()

function notifyLockSubscribers() {
  lockSubscribers.forEach((fn) => fn())
}

function lockBodyScroll() {
  if (bodyScrollLocks++ > 0) return
  savedScrollY = window.scrollY
  Object.assign(document.body.style, {
    position: "fixed",
    top: `-${savedScrollY}px`,
    left: "0",
    right: "0",
    width: "100%",
    overflow: "hidden",
  })
  notifyLockSubscribers()
}

function unlockBodyScroll() {
  if (--bodyScrollLocks > 0) return
  Object.assign(document.body.style, {
    position: "",
    top: "",
    left: "",
    right: "",
    width: "",
    overflow: "",
  })
  window.scrollTo(0, savedScrollY)
  notifyLockSubscribers()
}

const subscribeToBodyScrollLock = (onChange: () => void) => {
  lockSubscribers.add(onChange)
  return () => {
    lockSubscribers.delete(onChange)
  }
}

/**
 * True while any overlay holds the body scroll lock.
 *
 * Pinning <body> with `position: fixed` (see above) is what iOS honors, but it
 * also breaks *other* fixed elements: WebKit positions a nested fixed box
 * against the pinned body's layer — which is offset by the saved scroll and as
 * tall as the document — instead of the viewport, so a `bottom: 0` bar lands
 * mid-page and rides the scroll. Consumers use this to unmount themselves for
 * the duration; every locking overlay is full-screen on mobile, so there is
 * nothing to see behind it anyway.
 */
export function useBodyScrollLocked() {
  return React.useSyncExternalStore(
    subscribeToBodyScrollLock,
    () => bodyScrollLocks > 0,
    () => false
  )
}

/**
 * Locks page scroll while `active` — for any full-screen overlay that isn't a
 * FullPageView (e.g. hand-rolled `fixed inset-0` panels). Shares the same
 * ref-counted lock, so overlapping overlays compose correctly.
 */
export function useBodyScrollLock(active: boolean) {
  React.useEffect(() => {
    if (!active) return
    lockBodyScroll()
    return unlockBodyScroll
  }, [active])
}

interface FullPageViewProps {
  open: boolean
  onClose: () => void
  title?: React.ReactNode
  headerRight?: React.ReactNode
  children: React.ReactNode
  className?: string
  contentClassName?: string
  /**
   * When "right", the panel docks to the right on desktop (md+) with a backdrop.
   * On mobile it stays full-screen. Default: full-screen on all sizes.
   */
  side?: "right"
  /**
   * Tailwind width class applied at md+ when side="right". Default "md:w-[480px]".
   */
  desktopWidthClass?: string
}

export function FullPageView({
  open,
  onClose,
  title,
  headerRight,
  children,
  className,
  contentClassName,
  side,
  desktopWidthClass = "md:w-[480px]",
}: FullPageViewProps) {
  React.useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose()
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [open, onClose])

  // Keyed on `open` only (unlike the key handler above) — callers pass inline
  // `onClose` arrows, and re-running the lock on every parent render would
  // restore and re-pin the body scroll position each time.
  useBodyScrollLock(open)

  if (!open) return null

  const isRightPanel = side === "right"

  return (
    <div className="fixed inset-0 z-50">
      {isRightPanel && (
        <div
          className="absolute inset-0 bg-black/40 hidden md:block"
          onClick={onClose}
          aria-hidden="true"
        />
      )}
      <div
        className={cn(
          "absolute bg-background flex flex-col inset-0",
          isRightPanel && `md:inset-y-0 md:right-0 md:left-auto md:shadow-2xl ${desktopWidthClass}`,
          className
        )}
        role="dialog"
        aria-modal="true"
      >
        <SampleDataLabel />
        <header className="h-14 shrink-0 flex items-center gap-2 px-3">
          <Button
            variant="ghost"
            size="sm"
            onClick={onClose}
            className="h-9 w-9 p-0 shrink-0"
            aria-label="Back"
          >
            <ChevronLeft className="h-5 w-5" />
          </Button>
          {title ? (
            typeof title === "string" ? (
              <h2 className="text-base font-semibold truncate">{title}</h2>
            ) : (
              title
            )
          ) : null}
          {headerRight ? <div className="ml-auto flex items-center gap-2">{headerRight}</div> : null}
        </header>
        <div className={cn("flex-1 overflow-y-auto overscroll-contain", contentClassName)}>
          {children}
        </div>
      </div>
    </div>
  )
}
