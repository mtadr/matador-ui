"use client"

import * as React from "react"
import { cn } from "@/lib/utils"

/**
 * Backdrop for large empty panels on trade-log style pages: a ghosted session
 * chart that draws itself in — a wandering price line over a faded grid,
 * dashed buy/sell markers where executions would sit, and a live cursor
 * blinking at the tail where the next print would land. Purely decorative.
 */

// One session, left to right; the tail flattens into the cursor.
const TAPE_PATH =
  "M -20 210 C 30 210, 50 236, 90 224 S 150 168, 200 182 S 250 238, 300 214 " +
  "S 360 118, 420 136 S 480 196, 540 172 S 600 92, 660 108 S 720 158, 780 140 " +
  "S 840 150, 900 142 S 960 146, 1000 144"

const CURSOR = { x: 1000, y: 144 }

const MARKERS: { x: number; y: number; side: "buy" | "sell" }[] = [
  { x: 300, y: 214, side: "buy" },
  { x: 660, y: 108, side: "sell" },
  { x: 900, y: 142, side: "buy" },
]

const AXIS = ["09:30", "10:30", "11:30", "12:30", "13:30", "14:30", "15:30", "16:00"]

function Marker({ x, y, side, delay }: { x: number; y: number; side: "buy" | "sell"; delay: string }) {
  // Buys sit under the line pointing up; sells sit above pointing down.
  const points =
    side === "buy"
      ? `${x - 8},${y + 34} ${x + 8},${y + 34} ${x},${y + 20}`
      : `${x - 8},${y - 34} ${x + 8},${y - 34} ${x},${y - 20}`
  const stemY1 = side === "buy" ? y + 6 : y - 6
  const stemY2 = side === "buy" ? y + 18 : y - 18
  return (
    <g
      className={cn("animate-tape-rise motion-reduce:animate-none", side === "buy" ? "text-up" : "text-down")}
      style={{ animationDelay: delay }}
    >
      <line x1={x} y1={stemY1} x2={x} y2={stemY2} stroke="currentColor" strokeOpacity={0.35} strokeDasharray="2 3" />
      <polygon points={points} fill="none" stroke="currentColor" strokeOpacity={0.6} strokeWidth={1.25} strokeDasharray="3 2" />
    </g>
  )
}

export type TapeAccent = "live" | "paper"

export function EmptyStateTape({ accent = "live", className }: { accent?: TapeAccent; className?: string }) {
  const id = React.useId()
  const ink = accent === "paper" ? "var(--color-paper)" : "var(--color-live)"
  const gridId = `${id}-grid`
  const fadeId = `${id}-fade`
  const areaId = `${id}-area`
  const glowId = `${id}-glow`

  return (
    <div aria-hidden="true" className={cn("pointer-events-none absolute inset-0", className)}>
      <svg
        className="h-full w-full"
        viewBox="0 0 1200 320"
        preserveAspectRatio="xMidYMid slice"
      >
        <defs>
          <pattern id={gridId} width="60" height="40" patternUnits="userSpaceOnUse">
            <path d="M 60 0 L 0 0 0 40" fill="none" stroke="currentColor" strokeWidth={1} className="text-foreground" strokeOpacity={0.06} />
          </pattern>
          <radialGradient id={fadeId} cx="50%" cy="50%" r="60%">
            <stop offset="0%" stopColor="white" stopOpacity={1} />
            <stop offset="100%" stopColor="white" stopOpacity={0} />
          </radialGradient>
          <mask id={`${fadeId}-mask`}>
            <rect width="1200" height="320" fill={`url(#${fadeId})`} />
          </mask>
          <linearGradient id={areaId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={ink} stopOpacity={0.14} />
            <stop offset="100%" stopColor={ink} stopOpacity={0} />
          </linearGradient>
          <filter id={glowId} x="-10%" y="-40%" width="120%" height="180%">
            <feGaussianBlur stdDeviation="6" />
          </filter>
        </defs>

        <g mask={`url(#${fadeId}-mask)`}>
          <rect width="1200" height="320" fill={`url(#${gridId})`} />

          {/* Area under the line, faded in once the line has drawn. */}
          <path
            d={`${TAPE_PATH} L ${CURSOR.x} 320 L -20 320 Z`}
            fill={`url(#${areaId})`}
            className="animate-tape-rise motion-reduce:animate-none"
            style={{ animationDelay: "1.6s" }}
          />

          {/* Glow under the line. */}
          <path
            d={TAPE_PATH}
            pathLength={1}
            fill="none"
            stroke={ink}
            strokeOpacity={0.22}
            strokeWidth={9}
            strokeLinecap="round"
            filter={`url(#${glowId})`}
            className="animate-tape-draw motion-reduce:animate-none"
            style={{ strokeDasharray: 1 }}
          />
          <path
            d={TAPE_PATH}
            pathLength={1}
            fill="none"
            stroke={ink}
            strokeOpacity={0.55}
            strokeWidth={1.75}
            strokeLinecap="round"
            strokeLinejoin="round"
            className="animate-tape-draw motion-reduce:animate-none"
            style={{ strokeDasharray: 1 }}
          />

          {/* Last-price line running off the right edge. */}
          <line
            x1={CURSOR.x}
            y1={CURSOR.y}
            x2={1220}
            y2={CURSOR.y}
            stroke={ink}
            strokeOpacity={0.3}
            strokeDasharray="4 6"
            className="animate-tape-rise motion-reduce:animate-none"
            style={{ animationDelay: "2.2s" }}
          />

          {MARKERS.map((m, i) => (
            <Marker key={`${m.x}-${m.y}`} {...m} delay={`${1.2 + i * 0.35}s`} />
          ))}

          {/* Live cursor: the next print lands here. */}
          <g className="animate-tape-rise motion-reduce:animate-none" style={{ animationDelay: "2.2s" }}>
            <circle
              cx={CURSOR.x}
              cy={CURSOR.y}
              r={5}
              fill={ink}
              fillOpacity={0.35}
              className="animate-tape-ping motion-reduce:animate-none"
              style={{ transformBox: "fill-box", transformOrigin: "center" }}
            />
            <circle cx={CURSOR.x} cy={CURSOR.y} r={3.5} fill={ink} />
          </g>
        </g>
      </svg>

      {/* Session clock along the bottom edge. */}
      <div className="absolute inset-x-6 bottom-3 flex justify-between font-mono text-meta uppercase tracking-[0.12em] text-muted-foreground/35">
        {AXIS.map((t, i) => (
          <span key={t} className={cn(i % 2 === 1 && "hidden sm:block")}>
            {t}
          </span>
        ))}
      </div>
    </div>
  )
}
