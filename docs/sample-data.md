# The sample data

All of it is made in the browser when the page loads. Nothing is sent anywhere.
Your browser keeps three small things: who is signed in, the setup answers and the
chat's channel. The rest resets when you reload.

## The files

| File in `lib/kit/` | What it does |
|---|---|
| `install.ts` | Catches `fetch('/api/...')` and answers it. Other requests pass through. A screen's first requests take 0.8 seconds, so its loading screen shows: change `FIRST_LOAD_MS` to `0` to turn that off |
| `api.ts` | The list of paths and their answers |
| `book.ts` | Accounts, cash, open trades, waiting orders, notes. Opens and closes trades |
| `market.ts` | Stock prices, option prices, chart bars |
| `events.ts` | The Events panel: made-up economic reports, the earnings week, the upcoming list |
| `briefing.ts` | The Research page's briefing for each day, written from the sample prices, and which days are free |
| `picks.ts` | The six ranked picks in a briefing. The scores and stories are invented |
| `companies.ts` | 55 real companies, 11 per weekday, with rough sizes and made-up prices and estimates |
| `market-dates.ts` | Options expirations, Treasury auctions, Fed speakers, conferences and holidays, each at its usual time of year, with a line on why it matters |
| `flow.ts` | The Flow page: general desk lines, plus trades and moves taken from the sample prices |
| `signals.ts` | The signals in Flow and Automation. Each sample trade gets an entry and an exit signal, and every day has a few skipped ones and one rejected order |
| `archived-signals.ts` | Retired signals, the reason for each, and archive and restore |
| `signal-audit.ts` | The steps in a signal's audit log, with made-up names and data |
| `rules.ts` | The Entry checks and Watchdog rules, their histories and the market mood gauge |
| `rule-templates.ts` | The ready-made rules and packs behind the Templates button. The numbers are round starting points, not tested ones |
| `automation-api.ts` | Saves changes to channels, signals and rules |
| `activity.ts` | The Activity page's rows, and the most money in use on a day |
| `chat.ts` | The AI chat's scripted answers, and the events a real assistant would send |
| `chat-history.ts` | The finished conversation on the Components page |
| `order-preview.ts` | Checks an order before it is placed, for the ticket and the chat |
| `integrations.ts` | Saves outgoing webhook addresses. Nothing is sent |
| `brokers.ts` | The brokers on the setup page, with stand-in marks and made-up accounts |
| `onboarding.ts` | Remembers the setup answers in this browser |
| `clock.ts` | New York time, trading days, session hours |
| `seed.ts` | What the kit starts with. Change this file to tell your own story |
| `views.ts` | Turns the book into the shapes the screens read |

## The start

- Six paper accounts: Main ($25,000), Dev ($10,000), Spreads ($15,000), Starter
  ($1,000), Growth ($3,500) and Swing ($5,000).
- One made-up live account ($40,000). It is view only: no order, deposit or close
  goes through. Live and paper money are never added together.
- Trades and notes for the six full months before this one (`HISTORY_MONTHS`).
- Thirty scripted trading days, counted back from today (`SCRIPT`). A day with a
  note keeps its results.
- Every other trade is a coin flip. Last month lands at 65 to 80% wins and every
  other month at 45 to 65%, by day and by trade (`WIN_RATE`). A month that has only
  just begun can miss it.
- The live account and all accounts together stay between $35,000 and $150,000.
- The last full calendar month is a big winner in Main and Live (`BIG_MONTH` in
  `seed.ts`). It moves with the calendar: in December it is November. Its
  wins are bigger than its losses. Set it to `[]` to leave it out.
- One trade of each kind on the last 12 trading days without a note: shares, a
  call, a put and a spread (`MIXED_DAYS` in `book.ts`). The call always closes at
  the market close, two minutes before the bell. They trade at the sample prices,
  so some win and some lose.
- Up to five trades for today (`TODAY` in `book.ts`). Each one shows up when it closes,
  the first at 9:52 am New York time, so reload to see new ones. They never change a past day.
- Nine journal notes on the recent days, and the trades match them. Older months
  have general ones (`OLDER_NOTES`).
- Seven open paper trades and one order that waits for its price. Three are on SPY,
  one of them a 20 delta contract that expires on the next trading day, so
  Portfolio can show **Close all**. Live has none, so Portfolio opens on Paper. Set `START_WITH_OPEN_TRADES` in `seed.ts` to
  `'all'` for two live ones as well, or to `'none'`.
- The Trade page opens on SPY with six symbols to click (`TRADE_PAGE` in `seed.ts`).
  Any other symbol of up to six letters gets its own made-up price, chart and
  options (`listingOf` in `market.ts`).
- Five trading strategies, three channels (one with no
  webhook URL), three signals, five retired
  signals and ten rules. They fill
  the Automation page and place no trades.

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
- Every company in the earnings list can be opened on the trade page.
- Conferences and market dates follow their usual pattern. They are not looked
  up, so a real one may fall on another day.
- The earnings dates and estimates are invented. The companies did not announce
  them.

To show different numbers, change `seed.ts`, then run `npm test`.
