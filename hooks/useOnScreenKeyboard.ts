"use client"

import { useSyncExternalStore } from "react"

// The on-screen keyboard never resizes the layout viewport on iOS (and on
// modern Android Chrome, whose default is interactive-widget=resizes-visual):
// only the visual viewport shrinks. A `position: fixed; bottom: 0` bar keeps
// resolving against the layout viewport, so with the keyboard up it sits
// behind/above the keyboard and — once the browser scrolls the focused input
// into view — reads as stranded mid-page.
//
// "Keyboard open" requires BOTH signals below. The viewport metric alone
// proved unsafe: standalone-mode iOS can leave `window.innerHeight` stale
// (e.g. after launch or rotation) with no further resize event, which read as
// a permanently-open keyboard and hid the nav forever. Focus is the
// deterministic half — no editable element focused means no on-screen
// keyboard, whatever the viewport numbers claim — and the shrink metric only
// filters out hardware-keyboard focus, where the bar can stay.
// `height * scale` is the layout-CSS-px area the visual viewport covers,
// which keeps pinch-zoom (height shrinks, scale grows) from reading as a
// keyboard.
const KEYBOARD_MIN_PX = 140

// Debounce for the epoch bump: long enough to sit out the keyboard/status-bar
// resize animation, short enough that a stranded bar snaps back promptly.
const SETTLE_MS = 250

let editableFocused = false
let viewportShrunk = false
let keyboardOpen = false
// Bumped after viewport geometry settles — consumers use it to kick WebKit
// into re-resolving stale fixed positions (see useViewportEpoch).
let epoch = 0
let settleTimer: ReturnType<typeof setTimeout> | null = null
const subscribers = new Set<() => void>()

const notify = () => subscribers.forEach((cb) => cb())

const isEditable = (target: EventTarget | null): boolean => {
  if (!(target instanceof HTMLElement)) return false
  if (target.isContentEditable) return true
  const tag = target.tagName
  return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT"
}

const readShrunk = (): boolean => {
  const vv = window.visualViewport
  if (!vv) return false
  return window.innerHeight - vv.height * vv.scale > KEYBOARD_MIN_PX
}

const recompute = () => {
  const next = editableFocused && viewportShrunk
  if (next !== keyboardOpen) {
    keyboardOpen = next
    notify()
  }
}

const onFocusIn = (e: FocusEvent) => {
  editableFocused = isEditable(e.target)
  recompute()
}

const onFocusOut = () => {
  editableFocused = false
  recompute()
}

const onViewportChange = () => {
  viewportShrunk = readShrunk()
  recompute()
  if (settleTimer) clearTimeout(settleTimer)
  settleTimer = setTimeout(() => {
    settleTimer = null
    epoch++
    notify()
  }, SETTLE_MS)
}

const subscribe = (onChange: () => void) => {
  if (subscribers.size === 0 && typeof window !== "undefined") {
    editableFocused = isEditable(document.activeElement)
    viewportShrunk = readShrunk()
    keyboardOpen = editableFocused && viewportShrunk
    window.visualViewport?.addEventListener("resize", onViewportChange)
    // Layout-viewport resizes (rotation, browser-toolbar collapse, the iOS
    // in-call status bar) shift the innerHeight side of the comparison
    // without a visualViewport resize — and each is a moment WebKit may
    // strand a fixed bar, so they feed the settle epoch too.
    window.addEventListener("resize", onViewportChange)
    window.addEventListener("focusin", onFocusIn)
    window.addEventListener("focusout", onFocusOut)
    // Returning from the app switcher / a call re-lays-out the webview with
    // no resize event in some iOS versions.
    window.addEventListener("pageshow", onViewportChange)
    document.addEventListener("visibilitychange", onViewportChange)
  }
  subscribers.add(onChange)
  return () => {
    subscribers.delete(onChange)
    if (subscribers.size === 0 && typeof window !== "undefined") {
      window.visualViewport?.removeEventListener("resize", onViewportChange)
      window.removeEventListener("resize", onViewportChange)
      window.removeEventListener("focusin", onFocusIn)
      window.removeEventListener("focusout", onFocusOut)
      window.removeEventListener("pageshow", onViewportChange)
      document.removeEventListener("visibilitychange", onViewportChange)
      if (settleTimer) {
        clearTimeout(settleTimer)
        settleTimer = null
      }
    }
  }
}

/** True while the on-screen keyboard is (very likely) covering the viewport. */
export function useOnScreenKeyboard() {
  return useSyncExternalStore(subscribe, () => keyboardOpen, () => false)
}

/**
 * Increments shortly after any viewport change settles (keyboard shown or
 * dismissed, in-call status bar, rotation, tab restore). WebKit sometimes
 * keeps painting a `position: fixed` element at a stale offset after these —
 * the mid-page bar in the field reports — until something forces a fresh
 * style+layout pass on it. Consumers watch this to apply that kick.
 */
export function useViewportEpoch() {
  return useSyncExternalStore(subscribe, () => epoch, () => 0)
}
