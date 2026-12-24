/** The fewest days to expiration a new position may ask for. */
export const MIN_EXPIRATION_DAYS = 1;

/** The refusal's machine code, as previews, MCP and audit rows surface it. */
export const ZERO_DTE_DISABLED = 'zero_dte_disabled';

export const ZERO_DTE_DISABLED_MESSAGE = 'Same-day contracts are off: pick an expiration at least 1 day out.';

/** A request for a same-day contract, refused. */
export class ZeroDteDisabledError extends Error {
  readonly code = ZERO_DTE_DISABLED;

  constructor(message: string = ZERO_DTE_DISABLED_MESSAGE) {
    super(message);
    this.name = 'ZeroDteDisabledError';
  }
}

/** Throws ZeroDteDisabledError for a day count below 1: 0 asks for a contract that expires today. */
export function requireOpenableDays(days: number): number {
  if (days < MIN_EXPIRATION_DAYS) throw new ZeroDteDisabledError();
  return days;
}
