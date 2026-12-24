import type { TransactionData } from '@/lib/tradingData';
import type { CapitalTxn } from '@/lib/capitalDeployed';
import type { ClassifiableTransaction } from '@/lib/transactionLifecycle';

/** Inclusive ET calendar-day range, as `sync.pending` reports it. */
export type DayWindow = { start: string; end: string };

/**
 * Every field the dashboard reads off a transaction row, derived by grepping
 * the dashboard's import closure (dashboard page → UnifiedDashboard →
 * tradingDataService, capitalDeployedService, tradePairs,
 * transactionLifecycle, day-trades-list). The types those modules accept
 * (TransactionData, CapitalTxn, ClassifiableTransaction) are subsets of
 * this list, plus `mode`, which the lens filter reads. Add a field here
 * before a dashboard component starts reading it.
 */
export const DASHBOARD_TRANSACTION_FIELDS = [
  'id',
  'account-number',
  'symbol',
  'instrument-type',
  'action',
  'quantity',
  'executed-at',
  'transaction-date',
  'transaction-type',
  'transaction-sub-type',
  'net-value',
  'capital-reserve',
  'mode',
] as const;

export type DashboardTransactionField = (typeof DASHBOARD_TRANSACTION_FIELDS)[number];

/**
 * Compile-time guard: the build fails when a row type the dashboard's
 * modules accept grows a field the list above lacks. `description` is
 * declared on TransactionData but read nowhere, so it is not served.
 */
type DashboardReads =
  | Exclude<keyof TransactionData, 'description'>
  | keyof CapitalTxn
  | keyof ClassifiableTransaction;
type AssertNone<T extends never> = T;
export type UnservedDashboardFields = AssertNone<Exclude<DashboardReads, DashboardTransactionField>>;

/** The row reduced to DASHBOARD_TRANSACTION_FIELDS; absent fields stay absent. */
export function toDashboardRow<T extends object>(row: T): Partial<T> {
  const source = row as Record<string, unknown>;
  const out: Record<string, unknown> = {};
  for (const key of DASHBOARD_TRANSACTION_FIELDS) {
    if (source[key] !== undefined) out[key] = source[key];
  }
  return out as Partial<T>;
}

type TimedRow = { 'executed-at'?: unknown };

/** Newest first by `executed-at`; same order as the old per-comparison parse. */
export function sortNewestFirst<T extends TimedRow>(rows: T[]): T[] {
  const keyed = rows.map((row) => ({ row, ms: Date.parse(String(row['executed-at'])) }));
  keyed.sort((a, b) => b.ms - a.ms);
  return keyed.map((k) => k.row);
}

type MergeableRow = TimedRow & {
  id?: unknown;
  mode?: unknown;
  'account-number'?: unknown;
  'transaction-date'?: unknown;
};

/** What the phase-2 response is authoritative for. */
export type PendingScope = {
  windows: DayWindow[];
  /**
   * Accounts whose live rows the windows describe (`sync.accounts`). Absent
   * = every account: the synced request covers the whole live scope.
   */
  accounts?: string[];
};

const ET_DATE_FORMATTER = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/New_York',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

/** The row's ET trading day: `transaction-date`, else the fill time in ET. */
function dayOf(row: MergeableRow): string {
  const date = row['transaction-date'];
  if (typeof date === 'string' && date.length >= 10) return date.slice(0, 10);
  const ms = Date.parse(String(row['executed-at']));
  return Number.isNaN(ms) ? '' : ET_DATE_FORMATTER.format(ms);
}

function idKey(row: MergeableRow): string | null {
  return row.id == null ? null : String(row.id);
}

function isSuperseded(row: MergeableRow, scope: PendingScope, accounts: Set<string> | null): boolean {
  if (row.mode !== 'live') return false;
  if (accounts && !accounts.has(String(row['account-number'] ?? ''))) return false;
  const day = dayOf(row);
  return day !== '' && scope.windows.some((w) => day >= w.start && day <= w.end);
}

/** Last copy of each id wins, as in transactionsService's mergeSources. */
function dedupeById<T extends MergeableRow>(rows: T[]): T[] {
  const byId = new Map<string, T>();
  const anonymous: T[] = [];
  for (const row of rows) {
    const key = idKey(row);
    if (key === null) anonymous.push(row);
    else byId.set(key, row);
  }
  return [...byId.values(), ...anonymous];
}

export function mergePendingDays<T extends MergeableRow>(current: T[], incoming: T[], scope: PendingScope): T[] {
  const accounts = scope.accounts ? new Set(scope.accounts) : null;
  const fresh = dedupeById(incoming);
  const freshIds = new Set(fresh.map(idKey).filter((k): k is string => k !== null));
  const kept = current.filter((row) => {
    const key = idKey(row);
    if (key !== null && freshIds.has(key)) return false;
    return !isSuperseded(row, scope, accounts);
  });
  return sortNewestFirst([...kept, ...fresh]);
}

/**
 * The phase-2 request range: from the first pending day to the original
 * end. The cache-only read always lists today as pending when the window
 * reaches it, so the hull ends at today and the original `end-at` (which
 * leaves room for late fills in the user's local evening) is kept as is.
 */
export function pendingStartAt(windows: DayWindow[]): string | null {
  if (windows.length === 0) return null;
  const first = windows.reduce((min, w) => (w.start < min ? w.start : min), windows[0].start);
  return `${first}T00:00:00Z`;
}
