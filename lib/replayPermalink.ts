export const REPLAY_PARAM = 'replay';
export const REPLAY_CONTRACT_PARAM = 'contract';
export const REPLAY_INTERVAL_PARAM = 'iv';
export const REPLAY_AT_PARAM = 'at';

export const REPLAY_INTERVALS = ['1m', '2m', '3m', '5m', '10m'] as const;
export type ReplayInterval = (typeof REPLAY_INTERVALS)[number];
export const DEFAULT_REPLAY_INTERVAL: ReplayInterval = '2m';

export interface ReplayScope {
  symbol: string;
  contract?: string;
}

/** What the player reports back for the URL: the bar interval and parked minute. */
export interface ReplayView {
  interval: ReplayInterval;
  /** "HHMM" ET, or null at the default park (the lead-in before the first fill). */
  at: string | null;
}

const SYMBOL_RE = /^[A-Z][A-Z0-9./]{0,9}$/;
// OCC-style option symbols carry spaces and digits; cap the length and charset.
const CONTRACT_RE = /^[A-Z0-9 ./_-]{1,32}$/;
const AT_RE = /^([01]\d|2[0-3])([0-5]\d)$/;

type ParamReader = { get(name: string): string | null };

export function parseReplayScope(params: ParamReader): ReplayScope | null {
  const symbol = params.get(REPLAY_PARAM)?.trim().toUpperCase() ?? '';
  if (!SYMBOL_RE.test(symbol)) return null;
  const contract = params.get(REPLAY_CONTRACT_PARAM) ?? '';
  return CONTRACT_RE.test(contract) ? { symbol, contract } : { symbol };
}

export function parseReplayInterval(raw: string | null): ReplayInterval | null {
  return (REPLAY_INTERVALS as readonly string[]).includes(raw ?? '') ? (raw as ReplayInterval) : null;
}

/** Minutes after ET midnight for an "HHMM" param, or null when malformed. */
export function parseReplayAt(raw: string | null): number | null {
  const m = AT_RE.exec(raw ?? '');
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
}

/** "HHMM" for minutes after midnight. */
export function formatReplayAt(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return `${String(h).padStart(2, '0')}${String(m).padStart(2, '0')}`;
}

/**
 * Writes the replay's state onto `base` (the page's other params kept). A null
 * scope removes every replay param; a default interval or park is left out so
 * the plain link stays short.
 */
export function withReplayParams(
  base: URLSearchParams,
  scope: ReplayScope | null,
  view: ReplayView | null,
): URLSearchParams {
  const params = new URLSearchParams(base.toString());
  for (const key of [REPLAY_PARAM, REPLAY_CONTRACT_PARAM, REPLAY_INTERVAL_PARAM, REPLAY_AT_PARAM]) {
    params.delete(key);
  }
  if (!scope) return params;
  params.set(REPLAY_PARAM, scope.symbol);
  if (scope.contract) params.set(REPLAY_CONTRACT_PARAM, scope.contract);
  if (view && view.interval !== DEFAULT_REPLAY_INTERVAL) params.set(REPLAY_INTERVAL_PARAM, view.interval);
  if (view?.at) params.set(REPLAY_AT_PARAM, view.at);
  return params;
}
