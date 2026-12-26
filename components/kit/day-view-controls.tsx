import { parseOptionSymbol } from '@/utils/option-utils';

/** "Jan 8 600 Call" for one option; a spread already has a readable name. */
export function contractTitle(symbol: string): string {
  const parsed = parseOptionSymbol(symbol);
  if (!parsed) return symbol;
  const day = parsed.expirationDate.toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'America/New_York' });
  return `${day} ${parsed.strike} ${parsed.optionType}`;
}
