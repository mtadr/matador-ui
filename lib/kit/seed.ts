/** The made-up member: accounts, strategies, and thirty scripted trading days. */
import type { SampleChannel } from '@/lib/kit/automation-api';
import type { StrategyRow } from '@/lib/strategyForm';
import type { OptionKind } from '@/lib/kit/market';

export const MAIN = 'PAPER-DEMO-01';
export const DEV = 'PAPER-DEMO-02';
export const SPREADS = 'PAPER-DEMO-03';
/** Stands in for a brokerage account. Its money is as made up as the rest. */
export const LIVE = 'LIVE-DEMO-01';

export interface Account {
  number: string;
  kind: 'live' | 'paper';
  nickname: string;
  startingBalance: number;
  horizon: 'intraday' | 'swing';
  description: string | null;
  showOnDashboard: boolean;
  isDefault: boolean;
}

export const ACCOUNTS: Account[] = [
  { number: MAIN, kind: 'paper', nickname: 'Main', startingBalance: 25_000, horizon: 'swing', description: 'Sample account for single-leg trades.', showOnDashboard: true, isDefault: true },
  { number: DEV, kind: 'paper', nickname: 'Dev', startingBalance: 10_000, horizon: 'intraday', description: 'Sample account for trying new ideas.', showOnDashboard: true, isDefault: false },
  { number: SPREADS, kind: 'paper', nickname: 'Spreads', startingBalance: 15_000, horizon: 'swing', description: 'Sample account for vertical spreads.', showOnDashboard: true, isDefault: false },
  { number: 'PAPER-DEMO-04', kind: 'paper', nickname: 'Starter', startingBalance: 1_000, horizon: 'intraday', description: 'Sample account for a small start.', showOnDashboard: true, isDefault: false },
  { number: 'PAPER-DEMO-05', kind: 'paper', nickname: 'Growth', startingBalance: 3_500, horizon: 'swing', description: 'Sample account one step up.', showOnDashboard: true, isDefault: false },
  { number: 'PAPER-DEMO-06', kind: 'paper', nickname: 'Swing', startingBalance: 5_000, horizon: 'swing', description: 'Sample account for longer trades.', showOnDashboard: true, isDefault: false },
  { number: LIVE, kind: 'live', nickname: 'Live', startingBalance: 40_000, horizon: 'swing', description: 'Sample account that shows the Live view.', showOnDashboard: true, isDefault: false },
];

/** The accounts that only take one small trade now and then. */
export const SMALL_ACCOUNTS = ACCOUNTS.filter((a) => a.startingBalance <= 5_000);

/** One closed trade: when it opened and closed (New York time), what it traded and what it made or lost. */
export interface ScriptedTrade {
  open: string;
  close: string;
  symbol: string;
  kind: OptionKind;
  quantity: number;
  pnl: number;
  account: string;
}

export interface ScriptedNote {
  text: string;
  /** 1 low, 2 medium, 3 high, 4 max. */
  impact: 1 | 2 | 3 | 4;
  color: string;
}

export interface ScriptedDay {
  trades: ScriptedTrade[];
  note?: ScriptedNote;
}

type Row = [open: string, close: string, symbol: string, kind: 'C' | 'P', quantity: number, pnl: number, account?: string];

const day = (rows: Row[], note?: ScriptedNote): ScriptedDay => ({
  trades: rows.map(([open, close, symbol, kind, quantity, pnl, account = MAIN]) => (
    { open, close, symbol, kind: kind === 'C' ? 'call' : 'put', quantity, pnl, account }
  )),
  note,
});

const NOTES = {
  fomc: { text: "FOMC at 2:00. Said I'd sit out until the press conference, then bought calls at 2:01. Whipsawed both ways. Next time: flat by 1:45.", impact: 4, color: 'red-400' },
  overtrading: { text: '14 trades, and my plan said 3. The first two were good. The rest was me trying to make the day bigger.', impact: 3, color: 'orange-400' },
  revenge: { text: 'Stopped out on TSLA, doubled the size to win it back, and lost more. One loss is a cost. Two is a mood.', impact: 4, color: 'rose-400' },
  discipline: { text: 'Took one setup, let the stop and target do the work, and closed the laptop. Boring and green.', impact: 2, color: 'emerald-400' },
  noTrade: { text: 'Choppy open and nothing matched my rules. Zero trades is a position.', impact: 1, color: 'sky-400' },
  cpi: { text: 'Waited 15 minutes after CPI for spreads to settle. Better fill and a much calmer entry.', impact: 3, color: 'lime-400' },
  movedStop: { text: 'Widened the stop because I "knew" it would bounce. It didn\'t. Let the watchdog handle exits.', impact: 3, color: 'amber-400' },
  small: { text: 'Sized down today. Wrong on direction, but it was a small loss and I still have a clear head. Size small, stay in the game.', impact: 2, color: 'teal-400' },
  week: { text: 'Best trades were before 11:00 and worst after lunch. Testing a no-new-trades-after-noon rule on paper.', impact: 2, color: 'violet-400' },
} satisfies Record<string, ScriptedNote>;

const OVERTRADING: Row[] = [
  ['09:41', '09:58', 'SPY', 'C', 2, 148], ['10:04', '10:22', 'QQQ', 'C', 1, 96],
  ['10:31', '10:39', 'SPY', 'C', 2, -72], ['10:44', '10:52', 'NVDA', 'C', 2, -58],
  ['11:03', '11:12', 'SPY', 'P', 2, -64], ['11:20', '11:36', 'QQQ', 'P', 1, 31],
  ['11:48', '11:59', 'AMD', 'C', 2, -46], ['12:15', '12:31', 'SPY', 'C', 3, -87],
  ['12:52', '13:04', 'TSLA', 'C', 1, -93], ['13:18', '13:27', 'SPY', 'P', 2, -41],
  ['13:40', '13:58', 'QQQ', 'P', 1, 22], ['14:12', '14:20', 'SPY', 'C', 3, -69],
  ['14:45', '15:02', 'NVDA', 'P', 2, -52], ['15:20', '15:41', 'SPY', 'P', 3, -78],
];

/**
 * The last thirty trading days, oldest first. A day with a note keeps these
 * results. On the other days only the size counts: a coin flip picks win or lose.
 */
export const SCRIPT: ScriptedDay[] = [
  day([['09:46', '10:31', 'SPY', 'C', 2, 112], ['11:15', '12:02', 'AAPL', 'P', 1, -74]]),
  day([['10:05', '10:48', 'QQQ', 'P', 1, -98]]),
  day([['09:52', '11:20', 'NVDA', 'C', 2, 164], ['10:10', '10:42', 'AMD', 'C', 2, -61, DEV]]),
  day([['13:22', '14:40', 'MSFT', 'C', 1, -118]]),
  day([['09:44', '10:16', 'SPY', 'P', 2, 86], ['10:33', '11:01', 'META', 'C', 1, 122], ['13:50', '14:36', 'SPY', 'C', 2, -96]]),
  day([['10:02', '10:55', 'TSLA', 'P', 1, 187]]),
  day([['09:58', '10:40', 'AAPL', 'C', 2, -83], ['11:05', '11:51', 'QQQ', 'C', 1, 64, DEV]]),
  day([['14:01', '14:09', 'SPY', 'C', 3, -207], ['14:13', '14:31', 'SPY', 'P', 3, -186]], NOTES.fomc),
  day([['10:12', '11:34', 'NVDA', 'P', 2, 92]]),
  day([['09:49', '10:27', 'SPY', 'C', 1, 58], ['10:51', '11:29', 'AMD', 'P', 2, -44, DEV]]),
  day([['10:20', '11:15', 'META', 'P', 1, -131]]),
  day([['09:55', '11:42', 'QQQ', 'C', 2, 173]], NOTES.discipline),
  day([['09:43', '10:08', 'AAPL', 'P', 2, 71], ['13:14', '13:55', 'MSFT', 'P', 1, -89]]),
  day([]),
  day([['10:07', '10:59', 'SPY', 'P', 2, -77], ['11:10', '11:48', 'TSLA', 'C', 1, 108]]),
  day([['09:57', '10:44', 'NVDA', 'C', 2, 126], ['10:15', '10:57', 'QQQ', 'P', 1, -52, DEV]]),
  day(OVERTRADING, NOTES.overtrading),
  day([['10:01', '10:38', 'AMD', 'C', 2, 67]]),
  day([['09:46', '10:52', 'SPY', 'C', 2, 154]], NOTES.cpi),
  day([['10:24', '11:13', 'QQQ', 'P', 1, -69], ['10:40', '11:25', 'AAPL', 'C', 1, 43, DEV]]),
  day([['09:51', '10:06', 'TSLA', 'C', 1, -142], ['10:11', '10:34', 'TSLA', 'C', 2, -268]], NOTES.revenge),
  day([], NOTES.noTrade),
  day([['09:59', '11:07', 'META', 'C', 1, 139], ['10:30', '11:02', 'NVDA', 'P', 1, -37, DEV]]),
  day([['10:18', '14:52', 'MSFT', 'C', 1, -224]], NOTES.movedStop),
  day([['09:48', '10:29', 'SPY', 'P', 2, 97], ['11:02', '11:40', 'QQQ', 'C', 1, 55]]),
  day([['10:26', '11:09', 'AMD', 'P', 1, -34]], NOTES.small),
  day([['09:53', '10:47', 'NVDA', 'C', 2, 143], ['13:35', '14:21', 'SPY', 'P', 2, -91]]),
  day([['10:03', '10:41', 'AAPL', 'P', 1, -48], ['10:09', '10:53', 'QQQ', 'C', 1, 76, DEV]]),
  day([['09:47', '10:35', 'TSLA', 'P', 1, 161], ['10:14', '10:50', 'SPY', 'C', 2, 88], ['13:26', '14:17', 'QQQ', 'P', 2, -157]]),
  day([['10:08', '11:19', 'SPY', 'C', 1, -45], ['11:24', '11:58', 'META', 'P', 1, 62]]),
];

/**
 * The live account's closed trades, by day in SCRIPT (0 is the oldest). They
 * stay off the days whose notes count the trades. Coin flips pick the results.
 */
export const LIVE_SCRIPT: Array<[dayIndex: number, trade: ScriptedTrade]> = ([
  [0, ['10:12', '10:58', 'QQQ', 'C', 1, 61, LIVE]], [1, ['10:20', '11:06', 'AAPL', 'C', 1, -58, LIVE]],
  [3, ['09:56', '10:41', 'SPY', 'C', 1, 84, LIVE]], [5, ['10:31', '11:14', 'QQQ', 'P', 1, -47, LIVE]],
  [9, ['11:02', '11:50', 'NVDA', 'C', 1, -66, LIVE]], [10, ['10:08', '10:52', 'AMD', 'C', 1, 39, LIVE]],
  [13, ['09:54', '10:37', 'SPY', 'C', 1, 52, LIVE]], [14, ['13:20', '14:05', 'META', 'P', 1, -91, LIVE]],
  [17, ['10:16', '11:03', 'QQQ', 'P', 1, 73, LIVE]], [19, ['10:49', '11:22', 'SPY', 'C', 1, -44, LIVE]],
  [22, ['10:05', '10:33', 'TSLA', 'C', 1, -102, LIVE]], [24, ['10:42', '11:31', 'AAPL', 'C', 1, 48, LIVE]],
  [26, ['11:15', '11:52', 'QQQ', 'C', 1, -55, LIVE]], [28, ['10:27', '11:19', 'AAPL', 'P', 1, 67, LIVE]],
  [29, ['09:58', '10:36', 'NVDA', 'P', 1, -38, LIVE]],
] satisfies Array<[number, Row]>).map(([i, row]) => [i, day([row]).trades[0]]);

/**
 * The last full calendar month is a big winner in these accounts, so the
 * dashboard has a green month to show. It is made up, like everything here:
 * do not present it as a result. Set this to [] for a history without it.
 */
export const BIG_MONTH = [
  { account: MAIN, tradesPerDay: 3, dollarsPerTrade: 900 },
  { account: LIVE, tradesPerDay: 2, dollarsPerTrade: 1_000 },
];

/**
 * The trades that are open when the kit starts. 'paper': seven paper trades and
 * one waiting order. 'all': two live ones as well. 'none': nothing is open.
 */
export type OpenTrades = 'none' | 'paper' | 'all';
export const START_WITH_OPEN_TRADES: OpenTrades = 'paper';

/**
 * The share of winning days, and of winning trades, that every month lands in.
 * Each trade is a coin flip inside it. A month that has only just begun can miss it.
 */
export const WIN_RATE = {
  lastMonth: [0.65, 0.8],
  otherMonths: [0.45, 0.65],
} as const;

/** How many full calendar months of trades there are before this one. */
export const HISTORY_MONTHS = 6;

/** Journal notes for the older months, used in turn. They fit any day with trades. */
export const OLDER_NOTES: ScriptedNote[] = [
  { text: 'Wrote the plan before the open and stuck to it. The result matters less than that.', impact: 2, color: 'emerald-400' },
  { text: 'Chased the first move and paid for it with a bad fill. Wait for the pullback.', impact: 3, color: 'orange-400' },
  { text: 'Spreads were wide all morning. Limit orders at the mid, or no trade.', impact: 2, color: 'sky-400' },
  { text: 'Checked my phone more than the chart today. Set the stop, set the target, walk away.', impact: 1, color: 'violet-400' },
  { text: 'Slept badly and it showed. Half size on days like this.', impact: 3, color: 'amber-400' },
  { text: 'Good read on the open. Next time write down why I got in, not only where.', impact: 2, color: 'teal-400' },
];

/** What the Trade page shows before anyone searches. */
export const TRADE_PAGE = { symbol: 'SPY', recents: ['SPY', 'QQQ', 'NVDA', 'AAPL', 'TSLA', 'AMD'] };

/** The week-review note goes on the last Friday (or last day of a short week) that has no other note. */
export const WEEK_REVIEW = NOTES.week;
/** Goes on every half day in the sample history. */
export const HALF_DAY: ScriptedNote = { text: 'Half day. The closing bell rings at 1:00 PM ET, and trading is thin before the holiday. Check open trades by noon.', impact: 1, color: 'sky-400' };

/** Closed spreads in the Spreads account, by how many trading days ago they opened and closed. */
export const CLOSED_SPREADS = [
  { opened: 27, closed: 22, symbol: 'SPY', kind: 'call', effect: 'debit', width: 5, quantity: 1, pnl: 94 },
  { opened: 20, closed: 15, symbol: 'QQQ', kind: 'put', effect: 'credit', width: 5, quantity: 1, pnl: -138 },
  { opened: 13, closed: 11, symbol: 'SPY', kind: 'put', effect: 'credit', width: 5, quantity: 2, pnl: 112 },
  { opened: 8, closed: 4, symbol: 'AAPL', kind: 'put', effect: 'debit', width: 5, quantity: 1, pnl: -86 },
] as const;

const strategy = (id: number, name: string, fields: Partial<StrategyRow>): StrategyRow => ({
  id, name, symbols: ['SPY'], symbol_type: 'single', mode: 'paper', instrument: 'option', quantity: 1,
  expiration_days: 7, delta: 0.4, price_strategy_open: 'midpoint', price_strategy_close: 'midpoint',
  stop_loss: 25, dynamic_stop_loss: false, take_profit: 50, auto_close: true, time_segments: null,
  interval_match: null, event_filter: null, direction_filter: null, algo_match: null, channel_match: null,
  account_number: MAIN, trail: null, entry_mode: 'single', entry_groups: null, structure: 'single',
  spread_width: null, spread_effect: 'debit', strike_by_greeks: false, trade_size_usd: null, max_loss_usd: null,
  expiration_weekday: null, active: true, priority: id,
  created_at: '2026-01-05T15:00:00Z', updated_at: '2026-01-05T15:00:00Z', ...fields,
});

const channel = (id: number, code: string, name: string, account_number: string, webhook_enabled = true): SampleChannel => (
  { id, code, name, account_number, is_active: true, allow_live: false, announce: true, webhook_enabled, keyVersion: 1, created_at: '2026-01-05T15:00:00Z' }
);

export const CHANNELS: SampleChannel[] = [
  channel(1, 'demo-breakout', 'Morning breakout', MAIN),
  channel(2, 'demo-pullback', 'Pullback alerts', DEV),
  channel(3, 'demo-swing', 'Swing ideas', SPREADS, false),
];

export const STRATEGIES: StrategyRow[] = [
  strategy(1, 'SPY morning calls', { channel_match: ['demo-breakout'], direction_filter: 'long', quantity: 2, time_segments: [{ startTime: '09:45', endTime: '11:00', closeAtEnd: false }] }),
  strategy(2, 'QQQ puts, small size', { symbols: ['QQQ'], channel_match: ['demo-breakout'], direction_filter: 'short', stop_loss: 20, take_profit: 40 }),
  strategy(3, 'Tech pullbacks', { symbols: ['NVDA', 'AMD', 'AAPL'], symbol_type: 'multiple', channel_match: ['demo-pullback'], account_number: DEV, delta: 0.5, stop_loss: 30, take_profit: 60, trail: { mode: 'pct', distance: 20 } }),
  strategy(4, 'SPY call spread, 5 wide', { channel_match: ['demo-breakout', 'demo-swing'], account_number: SPREADS, structure: 'vertical', spread_width: 5, spread_effect: 'debit', expiration_days: 21, stop_loss: 50, take_profit: 80 }),
  strategy(5, 'TSLA, on pause', { symbols: ['TSLA'], channel_match: ['demo-pullback'], account_number: DEV, active: false, stop_loss: 35, take_profit: 70 }),
];
