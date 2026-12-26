<img src="components/kit/logo.png" alt="The matador-ui logo: a bull" width="120">

# matador-ui

Trading screens for Next.js. They run in your browser on made-up data.
You need no keys, no database and no account.

> **Everything here is sample data.** The prices, accounts, trades and journal
> notes are made up. Nothing here is a real result, and nothing here is advice.
> Last month is a big winner on purpose, to fill the screens. Do not show it as
> a real result, and label your screenshots "sample data".

## Start it

Use Node.js, or [use Docker](#start-it-with-docker). You need Node.js 22 or newer.

```bash
npm install
```

```bash
npm run dev
```

Then open <http://localhost:3000>.

`npm install` downloads the packages. After that, the kit works offline.
The screens send nothing to any server. Next.js, the tool that runs the kit,
sends its makers anonymous usage counts from your terminal. To stop that, run
`npx next telemetry disable`.

### Start it with Docker

You need Docker, and nothing else. In the kit's folder:

```bash
docker compose up --build
```

Then open <http://localhost:3000>. The first build downloads what it needs and
takes a few minutes. After that, the kit runs without the internet. It needs no
keys, settings, database or broker, and only your computer can open it.

If port 3000 is busy, pick another one:

```bash
UI_KIT_PORT=4000 docker compose up --build
```

To stop it, press Ctrl+C, then remove it:

```bash
docker compose down
```

Docker runs a finished build. To change the screens and see it at once, use
`npm run dev`.

## What you can do

First, the sample login. There is no account to make: type any email and open the link on the next page. The kit sends
no email, and your address stays in your browser. Log out from the profile picture's menu.
Then a short setup asks how much you have traded, and lets you pick a broker. The
connection is pretend: the kit contacts no broker and never asks for a password.

1. **Trade.** It opens on SPY, with seven sample trades in the list on the left.
   Click one, or click a price in the table. Click **Order**, then
   **Confirm**. Click **Spread** to trade two contracts as one.
2. **Portfolio.** It opens on Paper, with the sample trades and yours. They move, and you
   can close them. **Close all** closes every trade on one symbol. To start with none, set
   `START_WITH_OPEN_TRADES` to `'none'` in `lib/kit/seed.ts`.
3. **Dashboard.** See your days on the calendar. Click a day to see its trades
   and write a note. Under Timeline, click **Replay** to watch a trade play back.
   The Events panel lists market dates, made-up reports and earnings. Drag the
   slider to filter earnings by company size. **Live** shows
   one made-up account that you can look at but not trade.
4. **Automation.** Five tabs: Signals, Channels, Strategies, Entry checks and
   Watchdog. Add, change or switch off the sample ones. The kit only saves them.
   Entry checks and Watchdog have a Templates button with ready-made rules and
   packs. Every tab has a Docs button that opens its section.
   They place no trades, and the webhook URLs lead nowhere.
5. **Accounts.** Add a paper account, or move paper money in and out.
6. **Flow.** See the day's signals beside its market posts. Click a signal for its
   stock chart, option price history, result, order and options chain. **Audit
   log** lists each step, with its data in a JSON viewer. The latest day has
   shares, a call, a put, a spread, trades closed at the market close and one
   rejected order. The signals match the sample trades. Every headline is made up.
   Click **Replay** on a filled trade to watch it play back.
7. **Research.** A made-up morning briefing with six ranked picks a day. The trade
   ideas and days older than two weeks are locked, to show a members-only page.
   The locks are for show: the kit has no real plans behind them.
8. **Activity.** Every trade of a day, with its chart, result and replay. Click a
   day on the dashboard, then **Activity**, or use the arrows.
9. **AI chat.** Press ⌘K (Ctrl+K on Windows). Type `$NVDA`, "show my positions" or
   "preview 2 AAPL calls". The answers are scripted: no AI model is connected.
10. **Components.** See every button, chip, form, dialog, empty state, chart and chat
   card on one page. Each box names its file.
11. **The menus.** The profile picture opens Settings, Billing, Metrics, Docs and
   Log out. The logo switches accounts; on a phone, use Account.
   Docs holds section names only, for you to fill in. Settings → Integrations saves
   addresses for outgoing webhooks. The kit never sends anything to them.

Your changes last until you reload the page.

The sample market has SPY, QQQ, AAPL, MSFT, NVDA, AMD, TSLA and META.
It trades from 4:00 am to 8:00 pm New York time on trading days. At other times
prices move only a little.

## How it works

The screens ask for data with `fetch('/api/...')`, as they would with a real
server. The kit answers those requests inside the browser.

| Folder | What is in it |
|---|---|
| `app/` | One folder per screen, and the design system in `globals.css` |
| `components/` | The screens' parts. `components/ui/` holds the basic blocks |
| `components/kit/` | The login page's form, the menus, Settings, Flow, the Automation tabs, the Components page, live holdings, the account switcher and the bell with the sample-data note |
| `hooks/`, `lib/`, `utils/` | What the screens share: dates, money, spread math |
| `lib/kit/` | The sample data and the made-up market |

More detail: [docs/sample-data.md](docs/sample-data.md).

## Let your AI agent help

The kit has two skills, which are instructions an agent such as Claude Code can follow:

- **setup-trading-app** asks about your trading experience and your broker, then
  plans your app with you. Say: "Follow the setup-trading-app skill."
- **update-dependencies** updates the packages, runs the tests and opens a pull
  request. It is made for a weekly schedule. Say: "Every Monday at 9:00, run the
  update-dependencies skill in this repository."

They are in `.claude/skills/`. Another agent can read the same files.

## Use your own data

1. Build a server that answers the same `/api/...` paths. `lib/kit/api.ts` lists
   each path and the shape of its answer.
2. Remove `installSampleApi()` from `components/kit/app-root.tsx`. That file
   also loads the accounts and the dashboard from the sample book. Point those
   lines at your server.
3. Remove both `<NotificationBell />` lines from `components/kit/app-shell.tsx` once
   the data is real.

For a real AI chat, answer `POST /api/ai/chat` with the events in `lib/kit/chat.ts`.
Keep the model's key on your server.

**The sign-in is a sample, not security.** Anyone can type any email and get in.
Before you show anyone real data, make your server email the link, check it and
protect every request. The page calls `/api/auth/magic-link` and
`/api/auth/verify`. `lib/kit/session.ts` stands in for your server.

## Other commands

| Command | What it does |
|---|---|
| `npm run build` | Writes a static site to `out/` |
| `npm test` | Tests the sample data and the paper orders |
| `npm run typecheck` | Checks the types |
| `npm run lint` | Checks the code style |

## License

[MIT](LICENSE.md). You can use, change and share the code, also in paid work. The Matador
name, logo and pictures are not included, so replace them with your own. The broker
names on the setup page belong to their owners, who did not make or approve this kit.
