/** Answers for the Automation page: channels, signals and rules. */
import { BookError, type Book } from '@/lib/kit/book';
import { ADVICE, type Advice } from '@/lib/kit/rule-templates';
import { RULE_KINDS, rulesView, type RuleArea, type SampleRule } from '@/lib/kit/rules';
import { SIGNAL_RANGES, SIGNAL_STYLES, signalResults, type LegMode, type SignalRange } from '@/lib/kit/signals';
import { archivedSignals } from '@/lib/kit/archived-signals';
import { LISTINGS } from '@/lib/kit/market';
import { hash01, seedOf } from '@/lib/kit/random';

type Body = Record<string, unknown>;

export interface SampleChannel {
  id: number;
  code: string;
  name: string;
  account_number: string;
  is_active: boolean;
  allow_live: boolean;
  announce: boolean;
  /** False: it has no URL, so nothing outside can post to it. */
  webhook_enabled: boolean;
  /** Goes up when the key changes; the key is worked out from it. */
  keyVersion: number;
  created_at: string;
}

/** A made-up key, so the URL has the right shape. It opens nothing. */
const sampleKey = (c: SampleChannel): string => `demo-${Math.floor(hash01(seedOf(c.code), c.keyVersion) * 1e8).toString(36)}`;

export const channelFields = (c: SampleChannel) => {
  const { keyVersion: _version, ...row } = c;
  return { ...row, webhook_secret: c.webhook_enabled ? sampleKey(c) : null, has_webhook_secret: true, webhook_secret_rotated_at: null };
};

const nameFrom = (body: Body): string => {
  const name = typeof body.name === 'string' ? body.name.trim() : '';
  if (!name) throw new BookError('Give it a name first');
  return name;
};

const find = <T>(row: T | undefined, what: string): T => {
  if (!row) throw new BookError(`${what} not found`);
  return row;
};

/** Points the picked strategies at the channel, and the others away from it. */
function feedStrategies(book: Book, code: string, ids: unknown): void {
  if (!Array.isArray(ids)) return;
  book.strategies = book.strategies.map((s) => {
    const others = (s.channel_match ?? []).filter((c) => c !== code);
    return { ...s, channel_match: ids.includes(s.id) ? [...others, code] : others };
  });
}

export function saveChannel(book: Book, code: string | undefined, body: Body) {
  if (!code) {
    const name = nameFrom(body);
    const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'channel';
    const id = book.nextId();
    const created = `demo-${slug}`;
    const row: SampleChannel = {
      id, code: book.channels.some((c) => c.code === created) ? `${created}-${id}` : created, name, account_number: book.account(String(body.account_number)).number,
      is_active: true, allow_live: body.allow_live === true, announce: true, webhook_enabled: body.webhook_enabled === true, keyVersion: 1, created_at: new Date().toISOString(),
    };
    book.channels.push(row);
    feedStrategies(book, row.code, body.strategy_ids);
    return { success: true, channel: channelFields(row) };
  }
  const row = find(book.channels.find((c) => c.code === code), 'Channel');
  if (body.toggle_active) row.is_active = !row.is_active;
  if (body.rotate_secret) row.keyVersion += 1;
  if (typeof body.webhook_enabled === 'boolean') row.webhook_enabled = body.webhook_enabled;
  if (typeof body.announce === 'boolean') row.announce = body.announce;
  if (body.name !== undefined) row.name = nameFrom(body);
  if (typeof body.allow_live === 'boolean') row.allow_live = body.allow_live;
  if (body.account_number) row.account_number = book.account(String(body.account_number)).number;
  feedStrategies(book, row.code, body.strategy_ids);
  return { success: true, channel: channelFields(row) };
}

export function listSignals(book: Book, range: string | null) {
  const picked = SIGNAL_RANGES.includes(range as SignalRange) ? (range as SignalRange) : 'mtd';
  return { success: true, signals: signalResults(book, picked), archived: archivedSignals(book) };
}

export function createSignal(book: Book, body: Body) {
  const symbols = String(body.symbols ?? '').toUpperCase().split(/[\s,]+/).filter(Boolean);
  const unknown = symbols.find((s) => !LISTINGS[s]);
  if (!symbols.length) throw new BookError('Add at least one symbol, such as SPY');
  if (unknown) throw new BookError(`The sample market has no ${unknown}. Try SPY, AAPL or NVDA.`);
  const style = SIGNAL_STYLES.find((s) => s === body.style) ?? SIGNAL_STYLES[0];
  book.signals.push({
    id: book.nextId(), name: nameFrom(body), style, symbols, bars: Number(body.bars) || 5,
    legs: { paper: { account: book.accounts.find((a) => a.isDefault)!.number, enabled: true } },
  });
  return { success: true };
}

export function switchSignal(book: Book, id: number, body: Body) {
  const leg = find(book.signals.find((s) => s.id === id)?.legs[body.mode as LegMode], 'Signal');
  leg.enabled = body.enabled === true;
  return { success: true };
}

const areaOf = (raw: string): RuleArea => (raw === 'checks' ? 'checks' : 'watchdog');

export const listRules = (book: Book, area: string) => ({ success: true, ...rulesView(book, areaOf(area)) });

const MODES = ['paper', 'live', 'both'] as const;

/** The accounts a rule covers, in words. */
function scopeOf(book: Book, accounts: unknown): string {
  if (!Array.isArray(accounts)) return 'All accounts';
  const known = accounts.map((number) => find(book.accounts.find((a) => a.number === number), 'Account').number);
  if (known.length === 0) throw new BookError('Pick at least one account');
  return known.length === 1 ? known[0] : `${known.length} accounts`;
}

export function createRule(book: Book, area: string, body: Body) {
  const kind = String(body.kind);
  const value = Number(body.value);
  if (!RULE_KINDS[areaOf(area)][kind]) throw new BookError('Pick what the rule watches');
  if (!(value > 0)) throw new BookError('Enter a number above 0');
  const mode = MODES.find((m) => m === body.mode) ?? 'paper';
  const advice = String(body.advice) in ADVICE ? (body.advice as Advice) : undefined;
  const row: SampleRule = { id: book.nextId(), area: areaOf(area), name: nameFrom(body), kind, value, mode, scope: scopeOf(book, body.accounts), enabled: true, blocks: body.blocks === true, advice };
  book.rules.push(row);
  return { success: true };
}

export function changeRule(book: Book, id: number, body: Body) {
  find(book.rules.find((r) => r.id === id), 'Rule').enabled = body.enabled === true;
  return { success: true };
}

export function deleteRule(book: Book, id: number) {
  book.rules = book.rules.filter((r) => r.id !== id);
  return { success: true };
}
