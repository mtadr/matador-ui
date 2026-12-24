# The sample data

All of it is made in the browser when the page loads. Nothing is saved, and
nothing is sent anywhere.

## The files

| File in `lib/kit/` | What it does |
|---|---|
| `install.ts` | Catches `fetch('/api/...')` and answers it. Other requests pass through |
| `api.ts` | The list of paths and their answers |
| `book.ts` | Accounts, cash, open trades, waiting orders, notes. Opens and closes trades |
| `market.ts` | Stock prices, option prices, chart bars |
| `events.ts` | The made-up economic reports and earnings dates in the Events panel |
| `clock.ts` | New York time, trading days, session hours |
| `seed.ts` | What the kit starts with. Change this file to tell your own story |
| `views.ts` | Turns the book into the shapes the screens read |

## The start

- Three paper accounts: Main ($25,000), Dev ($10,000) and Spreads ($15,000).
- Thirty trading days, counted back from today. The scripted trades lose $346
  in total, and fewer than half of them win.
- Nine journal notes. The trades on those days match the notes.
- Five open trades: three single options, one debit spread, one credit spread.
- One order that waits for its price.
- Five trading strategies.

## The rules

- A price comes from the symbol and the time alone. Two people see the same
  prices at the same moment.
- Option prices use the Black-Scholes formula and a fixed volatility per symbol.
- A buy fills when your limit reaches the asking price. Otherwise it waits.
- A sell closes a contract you own, at the bid.
- A debit trade ties up what you paid. A credit spread ties up the most it can
  lose.
- A stop or a target closes the trade when the price reaches it.
- Orders for contracts that expire today are refused.
- In a replay, option quotes lean toward the price each scripted trade closed at,
  so the chart and the fills agree.
- The earnings dates and estimates are invented. The companies did not announce
  them.

To show different numbers, change `seed.ts`, then run `npm test`.
