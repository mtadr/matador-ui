/**
 * Sample templates for the Watchdog and Entry checks galleries. Every number is
 * a round starting point, not a tested one: change them before you use them.
 */
import type { AccountScope, WatchdogMode } from '@/lib/kit/order-types';

export type TemplateTier = 'basic' | 'medium' | 'advanced';
export type WatchdogTemplateTier = TemplateTier;
export type CheckTemplateTier = TemplateTier;

type Tiers = Record<TemplateTier, { label: string; blurb: string }>;

const TIER_ORDER: TemplateTier[] = ['basic', 'medium', 'advanced'];

export interface RuleTemplate {
  id: string;
  tier: TemplateTier;
  /** A key of `RULE_KINDS`. */
  kind: string;
  value: number;
  label: string;
  blurb: string;
  why: string;
  /** The saved rule's name. A card shows "Applied" when a rule has it. */
  name: string;
  /** No channels: it works without an alert. */
  notify: { channels: string[] };
}

export interface RuleRecipe {
  id: string;
  tier: TemplateTier;
  label: string;
  blurb: string;
  why: string;
  templateIds: string[];
}

export interface WatchdogTemplate extends RuleTemplate {
  /** The trigger in one line. */
  rule: string;
  /** Modes it can run in; all of them when left out. */
  modes?: WatchdogMode[];
  singleAccount?: boolean;
}
export type WatchdogRecipe = RuleRecipe;

const ALERT = { channels: ['in_app'] };
const SILENT = { channels: [] };

export const WATCHDOG_TIERS: Tiers = {
  basic: { label: 'Basic', blurb: 'Alerts and limits on new trades. Nothing here closes a position.' },
  medium: { label: 'Medium', blurb: 'Stops. They only move closer to the price, never away from it.' },
  advanced: { label: 'Advanced', blurb: 'Rules that close positions or cancel orders by themselves. Try them on paper first.' },
};

export const WATCHDOG_TEMPLATES: WatchdogTemplate[] = [
  { id: 'down-alert', tier: 'basic', kind: 'alert', value: 20, label: 'Drawdown alert', name: 'Drawdown alert', notify: ALERT,
    blurb: 'Tells you when a position is down 20%. Trades nothing.', rule: 'loss >= 20% → alert',
    why: 'A line to look at, not a stop. Set it a little before your stop, so you hear about a trade before the stop closes it.' },
  { id: 'giveback-alert', tier: 'basic', kind: 'giveback', value: 50, label: 'Give-back alert', name: 'Give-back alert', notify: ALERT,
    blurb: 'Tells you when a winner has given back half of its best gain.', rule: 'given back >= 50% of best gain → alert',
    why: 'A trade that was up 40% and is now up 20% has given back half. This only alerts. Add an exit rule if you want it closed.' },
  { id: 'position-cap', tier: 'basic', kind: 'cap', value: 8, label: 'Position cap', name: 'Position cap', notify: ALERT,
    blurb: 'Stops new trades while an account holds 8 positions.', rule: 'open positions >= 8 → block entry',
    why: 'Pick the number of positions you can really watch at once. Trades that are already open stay open.' },
  { id: 'symbol-size', tier: 'basic', kind: 'size', value: 5000, label: 'Size per symbol', name: 'Size per symbol', notify: ALERT,
    blurb: 'Stops an entry that would put more than $5,000 into one symbol.', rule: 'cost in one symbol > $5,000 → block entry',
    why: 'Shares, calls and puts on the same symbol count together, at what you paid. It keeps one idea from becoming the whole account.' },
  { id: 'daily-limit', tier: 'basic', kind: 'daily', value: 500, label: 'Daily loss limit', name: 'Daily loss limit', notify: ALERT,
    blurb: 'Stops new trades for the day after $500 of closed losses.', rule: 'closed P&L today <= −$500 → block entries until tomorrow',
    why: 'Only closed trades count. It closes nothing: it gives you a break until the next trading day. It covers one account at a time.',
    modes: ['paper', 'live'], singleAccount: true },
  { id: 'atr-trail', tier: 'medium', kind: 'atr', value: 3, label: 'ATR trailing stop', name: 'ATR trailing stop', notify: SILENT,
    blurb: 'Keeps the stop 3 ATR behind the best price.', rule: 'stop = best price − 3 × ATR(14)',
    why: 'ATR is the size of a normal move. A jumpy contract gets more room and a calm one gets less. It is silent because the stop moves often.' },
  { id: 'percent-trail', tier: 'medium', kind: 'trail', value: 15, label: 'Percent trailing stop', name: 'Percent trailing stop', notify: SILENT,
    blurb: 'Keeps the stop 15% behind the best price.', rule: 'stop = best price × (1 − 15%)',
    why: 'Simple, and it works from the first price. The same 15% is wide on a calm contract and tight on a jumpy one.' },
  { id: 'break-even', tier: 'medium', kind: 'even', value: 20, label: 'Break-even stop', name: 'Break-even stop', notify: SILENT,
    blurb: 'Moves the stop to your entry price once the trade is up 20%.', rule: 'best gain >= 20% → stop = entry',
    why: 'It is there so that a good trade does not turn into a losing one. A fast drop can still fill below the entry price.' },
  { id: 'missing-stop', tier: 'medium', kind: 'missing', value: 25, label: 'Stop on everything', name: 'Stop on everything', notify: ALERT,
    blurb: 'Adds a 25% stop to any position that has none.', rule: 'no stop → stop = entry × (1 − 25%)',
    why: 'A safety net for trades that came in without a stop. It never changes a stop you already set.' },
  { id: 'tighten', tier: 'medium', kind: 'tighten', value: 30, label: 'Tighten after a gain', name: 'Tighten after a gain', notify: SILENT,
    blurb: 'Once a trade has been up 30%, keeps the stop 10% under the price.', rule: 'best gain >= 30% → stop 10% below price',
    why: 'Loose at first, tight once the trade has worked. Use it with a wider stop for the start of the trade.' },
  { id: 'hard-stop', tier: 'advanced', kind: 'stop', value: 30, label: 'Hard stop', name: 'Hard stop', notify: ALERT,
    blurb: 'Closes a trade once it is down 30%.', rule: 'P&L <= −30% → close',
    why: 'The simplest protection. Options move fast, so the fill can be worse than the line you set.' },
  { id: 'take-profit', tier: 'advanced', kind: 'target', value: 100, label: 'Take profit', name: 'Take profit', notify: ALERT,
    blurb: 'Closes a trade once it has doubled.', rule: 'P&L >= +100% → close',
    why: 'Takes the win without a second thought. It also ends the trades that would have run further.' },
  { id: 'off-peak', tier: 'advanced', kind: 'peak', value: 20, label: 'Off-peak exit', name: 'Off-peak exit', notify: ALERT,
    blurb: 'Closes a trade once its price is 20% under its best price.', rule: 'price <= best price − 20% → close',
    why: 'It measures the price, not the profit, so it can also close a trade that was never up.' },
  { id: 'time-stop', tier: 'advanced', kind: 'time', value: 45, label: 'Time stop', name: 'Time stop', notify: ALERT,
    blurb: 'Closes a trade that has been open for 45 minutes.', rule: 'open >= 45 min → close',
    why: 'Options lose value while you wait. If the idea was a quick move and it did not come, the reason for the trade is gone.' },
  { id: 'chandelier', tier: 'advanced', kind: 'chandelier', value: 3, label: 'Chandelier exit', name: 'Chandelier exit', notify: ALERT,
    blurb: 'Trails the high of the stock by 3 ATR and closes when it is crossed.', rule: 'stock <= recent high − 3 × ATR → close',
    why: 'It reads the stock, because an option can trade too rarely for a steady ATR. The level only moves up.' },
  { id: 'before-bell', tier: 'advanced', kind: 'bell', value: 10, label: 'Out before the bell', name: 'Out before the bell', notify: ALERT,
    blurb: 'Closes what is still open 10 minutes before the market closes.', rule: '10 min before the close → close all',
    why: 'Nothing is held overnight, so news after hours cannot open a gap against you.' },
  { id: 'stale-order', tier: 'advanced', kind: 'order', value: 10, label: 'Cancel stale orders', name: 'Cancel stale orders', notify: ALERT,
    blurb: 'Cancels an order that has waited 10 minutes.', rule: 'order open >= 10 min → cancel',
    why: 'A price that made sense ten minutes ago may not now. Only the waiting order is canceled. Open positions are not touched.' },
];

export const WATCHDOG_RECIPES: WatchdogRecipe[] = [
  { id: 'eyes-open', tier: 'basic', label: 'Eyes open', blurb: 'Two alerts and a position cap. Closes nothing.',
    why: 'A calm way to start: you hear about trouble and still make every decision.', templateIds: ['down-alert', 'giveback-alert', 'position-cap'] },
  { id: 'every-trade-stopped', tier: 'medium', label: 'Every trade has a stop', blurb: 'Adds a missing stop, then follows the price.',
    why: 'The first rule makes sure there is a stop. The other two move it up. The tightest stop is the one that counts.', templateIds: ['missing-stop', 'atr-trail', 'break-even'] },
  { id: 'day-trader', tier: 'advanced', label: 'Day trader', blurb: 'A stop, a time limit and out before the bell.',
    why: 'For trades meant to last minutes or hours. Each one ends at the stop, at the time limit or at the end of the day.', templateIds: ['hard-stop', 'time-stop', 'before-bell', 'stale-order'] },
];

export type Advice = 'note' | 'alert' | 'smaller' | 'shares' | 'spread' | 'skip';

/** What a check says, in the app's order from mild to strong. */
export const ADVICE: Record<Advice, { label: string; variant: 'secondary' | 'cyan' | 'blue' | 'purple' | 'amber' }> = {
  note: { label: 'Note good setup', variant: 'secondary' },
  alert: { label: 'Alert', variant: 'cyan' },
  smaller: { label: 'Suggest downsize', variant: 'blue' },
  shares: { label: 'Suggest shares instead', variant: 'purple' },
  spread: { label: 'Suggest spread instead', variant: 'purple' },
  skip: { label: 'Suggest skip', variant: 'amber' },
};

export interface CheckTemplate extends RuleTemplate {
  params: {
    /** The condition in one line. */
    gate: string;
    /** The kind of entry it reads; every entry when null. */
    scope: string | null;
    advice: Advice;
    /** True skips the trade; false only says so. */
    blocks: boolean;
  };
}
export type CheckRecipe = RuleRecipe;

export const CHECK_TIERS: Tiers = {
  basic: { label: 'Basic', blurb: 'One condition each, and advice only. The trade still goes.' },
  medium: { label: 'Medium', blurb: 'Price levels and ideas for a different trade. Still advice only.' },
  advanced: { label: 'Advanced', blurb: 'These block. An entry that matches is skipped.' },
};

const check = (gate: string, advice: Advice, scope: string | null = null): CheckTemplate['params'] => ({ gate, scope, advice, blocks: false });
const block = (gate: string, scope: string | null = null): CheckTemplate['params'] => ({ gate, scope, advice: 'skip', blocks: true });

export const CHECK_TEMPLATES: CheckTemplate[] = [
  { id: 'choppy', tier: 'basic', kind: 'chop', value: 20, label: 'Choppy market', name: 'Choppy market', notify: ALERT, params: check('trend score < 20', 'alert'),
    blurb: 'Flags an entry when the price has been going sideways.', why: 'The score is 100 for a straight line and near 0 for back and forth. Many entries need a trend to work.' },
  { id: 'wide-spread', tier: 'basic', kind: 'spread', value: 12, label: 'Wide spread', name: 'Wide spread', notify: ALERT, params: check('option spread > 12%', 'alert', 'options'),
    blurb: 'Flags an option with a big gap between the buy and sell price.', why: 'You pay that gap on the way in and again on the way out. On a wide one, the trade starts well behind.' },
  { id: 'nervous', tier: 'basic', kind: 'vix', value: 20, label: 'Nervous market', name: 'Nervous market', notify: ALERT, params: check('VIX > 20', 'smaller'),
    blurb: 'Suggests a smaller trade when the VIX is over 20.', why: 'Prices swing more when the VIX is high, so the same size carries more risk.' },
  { id: 'report-soon', tier: 'basic', kind: 'event', value: 30, label: 'Report coming', name: 'Report coming', notify: ALERT, params: check('next big report < 30 min away', 'alert'),
    blurb: 'Flags an entry within 30 minutes of a big economic report.', why: 'Inflation, jobs and rate decisions can move everything at once, in either direction.' },
  { id: 'busy-name', tier: 'basic', kind: 'same', value: 2, label: 'Already in this name', name: 'Already in this name', notify: ALERT, params: check('open trades in this symbol >= 2', 'skip'),
    blurb: 'Suggests a skip when you already hold two trades in the symbol.', why: 'A third trade on the same symbol is usually more size, not a new idea.' },
  { id: 'low-cash', tier: 'basic', kind: 'cash', value: 1500, label: 'Low buying power', name: 'Low buying power', notify: ALERT, params: check('buying power < $1,500', 'skip'),
    blurb: 'Suggests a skip when under $1,500 is free.', why: 'Keeps some cash for the trades you already have. The Advanced twin blocks at the same number.' },
  { id: 'early', tier: 'basic', kind: 'opening', value: 10, label: 'First minutes', name: 'First ten minutes', notify: ALERT, params: check('minutes since the open < 10', 'skip'),
    blurb: 'Suggests a skip in the first 10 minutes of the day.', why: 'Spreads are wide and prices jump right after the open. Waiting costs little.' },
  { id: 'good-day', tier: 'medium', kind: 'green', value: 400, label: 'Up on the day', name: 'Up on the day', notify: ALERT, params: check('closed P&L today >= +$400', 'smaller'),
    blurb: 'Suggests smaller trades once you are up $400.', why: 'Good mornings are often given back in the afternoon. A smaller size keeps more of the day.' },
  { id: 'under-high', tier: 'medium', kind: 'high', value: 0.5, label: 'Right under a high', name: "Right under yesterday's high", notify: ALERT, params: check("distance to yesterday's high < 0.5%", 'alert'),
    blurb: "Flags an entry just under yesterday's high.", why: 'Prices often stall there. It says nothing once the price is through.' },
  { id: 'range-break', tier: 'medium', kind: 'range', value: 15, label: 'Opening range breakout', name: 'Opening range breakout', notify: SILENT, params: check('price > high of the first 15 min', 'note'),
    blurb: 'Notes when the price is over the high of the first 15 minutes.', why: 'A note for your own review. It sends no alert, and you can compare these trades with the others later.' },
  { id: 'use-shares', tier: 'medium', kind: 'spread', value: 20, label: 'Shares instead', name: 'Shares instead', notify: ALERT, params: check('option spread > 20%', 'shares', 'options'),
    blurb: 'Suggests shares when the option costs too much to trade.', why: 'The idea may be fine and the contract not. Shares usually have a much smaller gap between the buy and sell price.' },
  { id: 'use-spread', tier: 'medium', kind: 'vix', value: 25, label: 'Spread instead', name: 'Spread instead', notify: ALERT, params: check('VIX > 25', 'spread', 'options'),
    blurb: 'Suggests a two-leg spread when options are expensive.', why: 'You buy one option and sell another, so the high price works for you on one side. It also caps the gain.' },
  { id: 'loss-brake', tier: 'advanced', kind: 'loss', value: 500, label: 'Daily loss brake', name: 'Daily loss brake', notify: ALERT, params: block('closed P&L today <= −$500'),
    blurb: 'Blocks new entries after $500 of closed losses today.', why: 'It takes the decision away on the kind of day when it is hardest to make.' },
  { id: 'cash-floor', tier: 'advanced', kind: 'cash', value: 1500, label: 'Buying power floor', name: 'Buying power floor', notify: ALERT, params: block('buying power < $1,500'),
    blurb: 'Blocks new entries when under $1,500 is free.', why: 'The blocking twin of Low buying power. Run that one first and see what it would have stopped.' },
  { id: 'no-early', tier: 'advanced', kind: 'opening', value: 15, label: 'No early entries', name: 'No early entries', notify: ALERT, params: block('minutes since the open < 15'),
    blurb: 'Blocks entries in the first 15 minutes.', why: 'For signals that do poorly at the open. Exits still work.' },
  { id: 'no-late', tier: 'advanced', kind: 'late', value: 60, label: 'No late entries', name: 'No late entries', notify: ALERT, params: block('minutes to the close < 60'),
    blurb: 'Blocks entries in the last hour.', why: 'A late trade has little time to work before the bell. Exits still work.' },
];

export const CHECK_RECIPES: CheckRecipe[] = [
  { id: 'first-checks', tier: 'basic', label: 'First three checks', blurb: 'Sideways price, wide spread, report coming.',
    why: 'Three common reasons a good idea goes wrong. All three only advise.', templateIds: ['choppy', 'wide-spread', 'report-soon'] },
  { id: 'better-contract', tier: 'medium', label: 'A better way in', blurb: 'Suggests a smaller trade, shares or a spread.',
    why: 'These do not question the idea, only how you trade it.', templateIds: ['nervous', 'use-shares', 'use-spread'] },
  { id: 'account-guard', tier: 'advanced', label: 'Account guard', blurb: 'Blocks on a losing day or when cash is low.',
    why: 'Two limits on the account itself, whatever the signal says.', templateIds: ['loss-brake', 'cash-floor'] },
  { id: 'trading-hours', tier: 'advanced', label: 'Trading hours', blurb: 'No entries in the first 15 minutes or the last hour.',
    why: 'New trades only happen in the middle of the day. Open trades are still watched all day.', templateIds: ['no-early', 'no-late'] },
];

const members = <T extends RuleTemplate>(all: T[], recipe: RuleRecipe): T[] =>
  recipe.templateIds.flatMap((id) => all.filter((t) => t.id === id));

export const watchdogTiersInOrder = (): TemplateTier[] => TIER_ORDER;
export const watchdogTemplatesByTier = (tier: TemplateTier): WatchdogTemplate[] => WATCHDOG_TEMPLATES.filter((t) => t.tier === tier);
export const watchdogRecipeTemplates = (r: RuleRecipe): WatchdogTemplate[] => members(WATCHDOG_TEMPLATES, r);

/** Why a template cannot be applied as picked, or null when it can. */
export function watchdogTemplateBlocker(t: WatchdogTemplate, mode: WatchdogMode, accounts: AccountScope): string | null {
  if (t.modes && !t.modes.includes(mode)) return `${t.modes.map((m) => m[0].toUpperCase() + m.slice(1)).join(' or ')} only`;
  if (t.singleAccount && (typeof accounts === 'string' || accounts.length !== 1)) return 'Pick exactly one account';
  return null;
}

export const checkTiersInOrder = (): TemplateTier[] => TIER_ORDER;
export const checkTemplatesByTier = (tier: TemplateTier): CheckTemplate[] => CHECK_TEMPLATES.filter((t) => t.tier === tier);
export const checkRecipeTemplates = (r: RuleRecipe): CheckTemplate[] => members(CHECK_TEMPLATES, r);
export const isCheckTemplateEnforced = (t: CheckTemplate): boolean => t.params.blocks;
export const describeCheckGate = (gate: string): string => gate;
export const describeCheckScope = (scope: string | null): string | null => scope;
