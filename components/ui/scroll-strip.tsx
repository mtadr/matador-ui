"use client"

import * as React from "react"
import { cn } from "@/lib/utils"

export function ScrollStrip({
  className,
  innerClassName,
  children,
  ...rest
}: React.HTMLAttributes<HTMLDivElement> & { innerClassName?: string }) {
  const scroller = React.useRef<HTMLDivElement>(null)
  const [more, setMore] = React.useState({ left: false, right: false })

  React.useEffect(() => {
    const el = scroller.current
    if (!el) return
    const update = () => {
      const max = el.scrollWidth - el.clientWidth
      setMore({ left: el.scrollLeft > 2, right: el.scrollLeft < max - 2 })
    }
    update()
    el.addEventListener("scroll", update, { passive: true })
    const observer = new ResizeObserver(update)
    observer.observe(el)
    // Webfonts land after mount and change the children's widths.
    document.fonts?.ready.then(update)
    return () => {
      el.removeEventListener("scroll", update)
      observer.disconnect()
    }
  }, [])

  const fade =
    "pointer-events-none absolute inset-y-0 w-10 transition-opacity duration-200"

  return (
    <div className={cn("relative min-w-0 overflow-hidden", className)}>
      <div
        ref={scroller}
        {...rest}
        className={cn(
          "flex items-center overflow-x-auto no-scrollbar snap-x snap-proximity",
          innerClassName
        )}
      >
        {children}
      </div>
      <div
        aria-hidden="true"
        className={cn(fade, "left-0 bg-gradient-to-r from-panel to-transparent", more.left ? "opacity-100" : "opacity-0")}
      />
      <div
        aria-hidden="true"
        className={cn(fade, "right-0 bg-gradient-to-l from-panel to-transparent", more.right ? "opacity-100" : "opacity-0")}
      />
    </div>
  )
}
