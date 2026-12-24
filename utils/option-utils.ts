import { ParsedOption } from '@/types/parsed-option';

/** OCC option symbol: root, YYMMDD, C/P, strike × 1000 (one or more spaces after the root). */
export const OCC_SYMBOL_RE = /^([A-Z]+)\s+(\d{6})([CP])(\d{8})$/;

const EXPIRATION_FORMAT = new Intl.DateTimeFormat('en-US', {
  year: 'numeric',
  month: 'short',
  day: 'numeric',
  timeZone: 'America/New_York',
});

/**
 * Parse an option symbol into its components
 * @param symbol - Option symbol in format "SMR 250711C00036000" or "TSLL  250620P00012000"
 * @returns Parsed option data or null if invalid format
 */
export function parseOptionSymbol(symbol: string): ParsedOption | null {
  if (!symbol) return null;

  // Handle different spacing in symbols (some have one space, some have two)
  const match = symbol.match(OCC_SYMBOL_RE);

  if (!match) return null;

  const [, main, yymmdd, type, strikeRaw] = match;
  const year = "20" + yymmdd.slice(0, 2);
  const month = yymmdd.slice(2, 4);
  const day = yymmdd.slice(4, 6);

  // Use America/New_York timezone for expiration date
  const expiration = new Date(`${year}-${month}-${day}T00:00:00-05:00`);
  const expirationStr = EXPIRATION_FORMAT.format(expiration);

  const optionType = type === "C" ? "Call" : "Put";
  const strike = (parseInt(strikeRaw, 10) / 1000).toFixed(2);

  return {
    main,                // Underlying symbol
    expiration: expirationStr, // Formatted expiration date
    expirationDate: expiration, // Date object for further manipulation
    optionType,          // "Call" or "Put"
    strike,              // Strike price formatted as decimal
    raw: symbol,         // Original symbol
    typeCode: type,      // "C" or "P"
    strikeRaw            // Raw strike value
  };
}

/**
 * Get a human-readable description of an option symbol
 * @param symbol - Option symbol
 * @returns Human readable description or the original symbol if parsing fails
 */
export function getOptionDescription(symbol: string): string {
  const parsed = parseOptionSymbol(symbol);
  if (!parsed) return symbol;

  return `${parsed.main} ${parsed.strike} ${parsed.optionType} ${parsed.expiration}`;
}

export default {
  parseOptionSymbol,
  getOptionDescription
};
