import * as React from "react"

// Shown as a muted caption under loading skeletons. Add your own.
export const MOTIVATION_QUOTES = [
  "Keep Calm and Trade On",
  "Patience is Key",
  "Less is More",
  "Quality Over Quantity",
  "Trade Smart, Not Hard",
  "Buy 2 instead of 10",
  "Max Loss 10%",
  "Always Another Trade #NOFOMO",
  "Don't Overtrade",
  "Wait for the Right Setup",
  "Trend is your friend",
  "Have a Great Day",
  "Always Set Stoploss #keepprofits",
]

// Rotation cursor, seeded once per page load (module scope, so no impure call
// happens during render) and advanced by every skeleton that mounts, so two
// loads in a row show different quotes.
let cursor = Math.floor(Math.random() * MOTIVATION_QUOTES.length)

/** One quote, fixed for the life of the component. */
export function useMotivationQuote(): string {
  const [quote] = React.useState(() => {
    const q = MOTIVATION_QUOTES[cursor % MOTIVATION_QUOTES.length]
    cursor += 1
    return q
  })
  return quote
}
