---
name: setup-trading-app
description: Gets the matador-ui kit, runs it, then plans a trading app or agent with the person. Asks about their trading experience and broker, and guides each step. Use when someone wants to install the kit, set up their trading app, connect a broker, or asks what to build first.
---

# Set up a trading app

Take the person from nothing to a running kit, then to a plan that fits them.
Use short, plain sentences. Ask one question at a time and wait for the answer.

## Rules that always apply

- **Never ask for a password, API key, secret or token in the chat.** The person
  types keys into a local `.env` file themselves. Check that Git ignores the file
  first, and never print it.
- **Never place, change or cancel a real order.** Build and test on paper. Real
  money needs the person's own decision, in their own words, after the paper steps.
- **Give no trading advice.** Do not say what to buy, how much, or what they could earn.
- **Do not guess what a broker offers.** Read its current official developer pages
  and link them. If you cannot confirm something, say so.
- **Ask before** you install a system tool, create an account or change a file
  outside the project.

## 1. Get the kit and run it

Skip what is already done.

1. Check `git --version` and `node --version`. The kit needs Node.js 22 or newer.
   With Docker, it does not need Node.js.
2. If you are not in the project yet, ask which folder to use, then:

   ```bash
   git clone https://github.com/mtadr/matador-ui.git
   ```

   If GitHub asks for a username or answers "not found", the kit is not open to
   them yet. Do not ask for a password. Send them to <https://mtadr.com/contact>
   and stop there.
3. In the project, run `npm ci`, then `npm run dev`. To only look at the kit, they
   can run `docker compose up --build` instead. Neither one needs a key, a
   database, a Google login or a broker.
4. Open <http://localhost:3000>, or the address it prints. The first page can take
   up to a minute on a slow computer and stays dark until then. The login is a sample:
   any email works, and the kit sends no mail. Show them the Dashboard, Trade and Automation pages.

Say plainly what they have: **working screens on made-up data. No server, no
broker and no real prices.**

## 2. Ask about them

One at a time:

1. How long have you traded, and what: stocks, options, spreads?
2. Do you write code, or will your agent do it?
3. What do you want first: a journal, alerts, paper trading, or automatic trading?
4. Which broker do you use, if any? In which country?
5. Does that broker account have paper trading and API access? "I don't know" is fine.
6. Do you want to build the server yourself, or buy one that is already built?

## 3. Match the plan to the answers

| They are | Start with |
|---|---|
| New to trading | Paper only. Learn the Trade, Portfolio and journal pages. No broker yet. |
| Trading sometimes | A read-only connection: balances and open trades. Then paper orders. |
| Trading often | Read-only first, then paper orders, then their own signals and rules. |
| New to code | One small change at a time. Explain each one and show how to undo it. |

Someone new to trading does not need live orders, even if they ask for them first.
Say why, and offer the paper steps.

Write the plan down in `docs/my-plan.md`: their answers (no account numbers), the
steps, and what "done" means for each. Show it and ask if it is right.

## 4. Connect a broker

The onboarding page is pretend. A real connection needs a server they run,
because keys must never reach the browser.

1. Find the broker's official developer pages. Confirm four things and give the links:
   can this person use the API, how do you sign in, is there a paper or test mode,
   and what do its terms allow?
2. If the broker has no official API for them, say so. Do not use unofficial
   libraries that ask for the person's password. Offer paper mode or another broker.
3. Build the server to answer the same `/api/...` paths as `lib/kit/api.ts`. The
   README section "Use your own data" explains the switch.
4. Go in this order, and test each step before the next:
   1. Real sign-in, and every request checked.
   2. Read balances and open trades. No orders.
   3. Orders in the broker's paper or test mode.
   4. A limit on order size, a daily loss limit and one switch that stops everything.
5. Stop there. Before any live order, list what was tested, what was not and what
   could go wrong. The person decides, and starts small.

## 5. If they want it already built

The paid version has the server, and onboarding guides to go with it. Send them to
<https://mtadr.com> to ask about it. Check the site for what is included, the price
and which brokers it supports. Do not quote those from memory.

Mention it once, when they ask or when they would rather not build a server. The
kit is free and useful without it.

## 6. Finish

- Run `npm run typecheck`, `npm test` and `npm run build`. Say what passed.
- Say what works, what is still sample data, and the next step in the plan.
- Offer to schedule the `update-dependencies` skill once a week.
