/**
 * The companies in the sample market besides the ones in the scripted trades.
 * The names are real. The sizes, prices and volatility are rough, and the
 * earnings estimates are invented.
 */
export interface Company {
  symbol: string;
  name: string;
  /** Rough market value, in billions of dollars. */
  capB: number;
  /** The price the made-up curve moves around. */
  level: number;
  /** Yearly volatility: 0.15 is calm, 0.6 is wild. */
  vol: number;
  /** Made-up earnings per share estimate. */
  eps: number;
  /** Before the open or after the close. */
  time: 'bmo' | 'amc';
}

type Row = [symbol: string, name: string, capB: number, level: number, vol: number, eps: number, time: 'bmo' | 'amc'];

/** Who reports on each weekday, Monday first. Every day mixes giants with smaller names, so the size filter has work to do. */
const ROWS: Row[][] = [
  [
    ['AMD', 'Advanced Micro Devices', 230, 140, 0.5, 0.92, 'amc'],
    ['JPM', 'JPMorgan Chase', 750, 270, 0.24, 4.62, 'bmo'],
    ['PLTR', 'Palantir', 350, 150, 0.62, 0.17, 'amc'],
    ['MCD', "McDonald's", 215, 300, 0.18, 3.05, 'bmo'],
    ['PANW', 'Palo Alto Networks', 125, 190, 0.36, 0.89, 'amc'],
    ['SBUX', 'Starbucks', 100, 90, 0.3, 0.68, 'amc'],
    ['CRWD', 'CrowdStrike', 110, 440, 0.45, 0.94, 'amc'],
    ['MAR', 'Marriott', 75, 270, 0.27, 2.41, 'bmo'],
    ['EA', 'Electronic Arts', 45, 165, 0.25, 1.98, 'amc'],
    ['CLX', 'Clorox', 17, 135, 0.23, 1.44, 'bmo'],
    ['ETSY', 'Etsy', 11, 60, 0.52, 0.61, 'bmo'],
  ],
  [
    ['MSFT', 'Microsoft', 3200, 430, 0.24, 3.1, 'amc'],
    ['TSLA', 'Tesla', 1050, 330, 0.6, 0.58, 'amc'],
    ['LLY', 'Eli Lilly', 800, 820, 0.34, 5.48, 'bmo'],
    ['V', 'Visa', 640, 340, 0.2, 2.71, 'amc'],
    ['KO', 'Coca-Cola', 300, 70, 0.15, 0.74, 'bmo'],
    ['UBER', 'Uber', 180, 88, 0.38, 0.63, 'bmo'],
    ['LMT', 'Lockheed Martin', 110, 470, 0.22, 6.52, 'bmo'],
    ['MMM', '3M', 80, 150, 0.26, 1.97, 'bmo'],
    ['CMG', 'Chipotle', 65, 52, 0.33, 0.29, 'amc'],
    ['SNAP', 'Snap', 15, 10, 0.65, 0.07, 'amc'],
    ['MTCH', 'Match Group', 10.5, 34, 0.42, 0.78, 'amc'],
  ],
  [
    ['META', 'Meta Platforms', 1450, 580, 0.34, 5.4, 'amc'],
    ['GOOGL', 'Alphabet', 2300, 190, 0.3, 2.18, 'amc'],
    ['WMT', 'Walmart', 760, 95, 0.2, 0.62, 'bmo'],
    ['NFLX', 'Netflix', 480, 1100, 0.36, 6.05, 'amc'],
    ['DIS', 'Disney', 200, 110, 0.27, 1.38, 'bmo'],
    ['QCOM', 'Qualcomm', 170, 155, 0.36, 2.83, 'amc'],
    ['BA', 'Boeing', 160, 210, 0.36, -0.44, 'bmo'],
    ['SHOP', 'Shopify', 140, 110, 0.55, 0.31, 'bmo'],
    ['TGT', 'Target', 45, 100, 0.34, 1.86, 'bmo'],
    ['GM', 'General Motors', 70, 75, 0.34, 2.31, 'bmo'],
    ['ROKU', 'Roku', 12, 85, 0.6, 0.09, 'amc'],
  ],
  [
    ['AAPL', 'Apple', 3600, 240, 0.26, 1.62, 'amc'],
    ['AMZN', 'Amazon', 2300, 215, 0.3, 1.47, 'amc'],
    ['COST', 'Costco', 420, 950, 0.21, 4.28, 'amc'],
    ['XOM', 'ExxonMobil', 480, 110, 0.23, 1.74, 'bmo'],
    ['MA', 'Mastercard', 520, 570, 0.21, 3.96, 'bmo'],
    ['CAT', 'Caterpillar', 190, 390, 0.29, 4.91, 'bmo'],
    ['INTC', 'Intel', 105, 24, 0.55, 0.08, 'amc'],
    ['COIN', 'Coinbase', 75, 290, 0.7, 1.12, 'amc'],
    ['ABNB', 'Airbnb', 80, 128, 0.35, 0.66, 'amc'],
    ['LUV', 'Southwest Airlines', 18, 32, 0.38, 0.42, 'bmo'],
    ['PINS', 'Pinterest', 22, 34, 0.48, 0.36, 'amc'],
  ],
  [
    ['NVDA', 'NVIDIA', 3700, 150, 0.48, 0.81, 'bmo'],
    ['AVGO', 'Broadcom', 1100, 240, 0.45, 1.58, 'bmo'],
    ['HD', 'Home Depot', 380, 370, 0.22, 3.12, 'bmo'],
    ['BAC', 'Bank of America', 340, 45, 0.25, 0.89, 'bmo'],
    ['CVX', 'Chevron', 270, 152, 0.23, 2.24, 'bmo'],
    ['AXP', 'American Express', 210, 300, 0.27, 3.58, 'bmo'],
    ['NKE', 'Nike', 105, 72, 0.33, 0.44, 'bmo'],
    ['CL', 'Colgate-Palmolive', 72, 88, 0.18, 0.91, 'bmo'],
    ['DELL', 'Dell', 85, 125, 0.45, 2.27, 'bmo'],
    ['DAL', 'Delta Air Lines', 35, 55, 0.4, 1.53, 'bmo'],
    ['CROX', 'Crocs', 10.2, 105, 0.45, 2.66, 'bmo'],
  ],
];

export const COMPANIES_BY_WEEKDAY: Company[][] = ROWS.map((day) => day.map(
  ([symbol, name, capB, level, vol, eps, time]) => ({ symbol, name, capB, level, vol, eps, time }),
));

/** Strikes sit further apart on higher prices. */
export function strikeStepFor(level: number): number {
  if (level < 60) return 1;
  if (level < 200) return 2.5;
  return level < 700 ? 5 : 10;
}
