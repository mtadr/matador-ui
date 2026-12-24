/**
 * Market Hours Service
 * Provides information about NYSE market hours, holidays, and early closures
 */

export interface MarketHoliday {
  date: string; // YYYY-MM-DD format
  name: string;
  type: 'closed' | 'early-close';
  closeTime?: string; // For early close days, e.g., "1:00 PM ET"
}

/**
 * NYSE Market Holidays and Early Close Days
 */
const MARKET_HOLIDAYS_2026: MarketHoliday[] = [
  {
    date: '2026-01-01',
    name: "New Year's Day",
    type: 'closed',
  },
  {
    date: '2026-01-19',
    name: 'Martin Luther King, Jr. Day',
    type: 'closed',
  },
  {
    date: '2026-02-16',
    name: "Washington's Birthday",
    type: 'closed',
  },
  {
    date: '2026-04-03',
    name: 'Good Friday',
    type: 'closed',
  },
  {
    date: '2026-05-25',
    name: 'Memorial Day',
    type: 'closed',
  },
  {
    date: '2026-06-19',
    name: 'Juneteenth National Independence Day',
    type: 'closed',
  },
  {
    date: '2026-07-03',
    name: 'Independence Day (observed)',
    type: 'closed',
  },
  {
    date: '2026-09-07',
    name: 'Labor Day',
    type: 'closed',
  },
  {
    date: '2026-11-26',
    name: 'Thanksgiving Day',
    type: 'closed',
  },
  {
    date: '2026-11-27',
    name: 'Day After Thanksgiving',
    type: 'early-close',
    closeTime: '1:00 PM ET',
  },
  {
    date: '2026-12-24',
    name: 'Christmas Eve',
    type: 'early-close',
    closeTime: '1:00 PM ET',
  },
  {
    date: '2026-12-25',
    name: 'Christmas Day',
    type: 'closed',
  },
];

const MARKET_HOLIDAYS_2027: MarketHoliday[] = [
  {
    date: '2027-01-01',
    name: "New Year's Day",
    type: 'closed',
  },
  {
    date: '2027-01-18',
    name: 'Martin Luther King, Jr. Day',
    type: 'closed',
  },
  {
    date: '2027-02-15',
    name: "Washington's Birthday",
    type: 'closed',
  },
  {
    date: '2027-03-26',
    name: 'Good Friday',
    type: 'closed',
  },
  {
    date: '2027-05-31',
    name: 'Memorial Day',
    type: 'closed',
  },
  {
    date: '2027-06-18',
    name: 'Juneteenth National Independence Day (observed)',
    type: 'closed',
  },
  {
    date: '2027-07-05',
    name: 'Independence Day (observed)',
    type: 'closed',
  },
  {
    date: '2027-09-06',
    name: 'Labor Day',
    type: 'closed',
  },
  {
    date: '2027-11-25',
    name: 'Thanksgiving Day',
    type: 'closed',
  },
  {
    date: '2027-11-26',
    name: 'Day After Thanksgiving',
    type: 'early-close',
    closeTime: '1:00 PM ET',
  },
  {
    date: '2027-12-24',
    name: 'Christmas Day (observed)',
    type: 'closed',
  },
];

const MARKET_HOLIDAYS_2028: MarketHoliday[] = [
  // No New Year's Day holiday observed (falls on Saturday)
  {
    date: '2028-01-17',
    name: 'Martin Luther King, Jr. Day',
    type: 'closed',
  },
  {
    date: '2028-02-21',
    name: "Washington's Birthday",
    type: 'closed',
  },
  {
    date: '2028-04-14',
    name: 'Good Friday',
    type: 'closed',
  },
  {
    date: '2028-05-29',
    name: 'Memorial Day',
    type: 'closed',
  },
  {
    date: '2028-06-19',
    name: 'Juneteenth National Independence Day',
    type: 'closed',
  },
  {
    date: '2028-07-03',
    name: 'Day Before Independence Day',
    type: 'early-close',
    closeTime: '1:00 PM ET',
  },
  {
    date: '2028-07-04',
    name: 'Independence Day',
    type: 'closed',
  },
  {
    date: '2028-09-04',
    name: 'Labor Day',
    type: 'closed',
  },
  {
    date: '2028-11-23',
    name: 'Thanksgiving Day',
    type: 'closed',
  },
  {
    date: '2028-11-24',
    name: 'Day After Thanksgiving',
    type: 'early-close',
    closeTime: '1:00 PM ET',
  },
  {
    date: '2028-12-25',
    name: 'Christmas Day',
    type: 'closed',
  },
];

// Combine all years
const ALL_MARKET_HOLIDAYS = [
  ...MARKET_HOLIDAYS_2026,
  ...MARKET_HOLIDAYS_2027,
  ...MARKET_HOLIDAYS_2028,
];

/**
 * Regular market hours for NYSE
 */
export const REGULAR_MARKET_HOURS = {
  open: '9:30 AM ET',
  close: '4:00 PM ET',
  preMarket: '6:30 AM ET',
};

/**
 * Get all market holidays
 */
export function getAllMarketHolidays(): MarketHoliday[] {
  return ALL_MARKET_HOLIDAYS;
}

/**
 * Get market holidays for a specific year
 */
export function getMarketHolidaysByYear(year: number): MarketHoliday[] {
  switch (year) {
    case 2026:
      return MARKET_HOLIDAYS_2026;
    case 2027:
      return MARKET_HOLIDAYS_2027;
    case 2028:
      return MARKET_HOLIDAYS_2028;
    default:
      return [];
  }
}

/**
 * Check if a specific date is a market holiday or early close
 */
export function getMarketHoliday(date: string): MarketHoliday | null {
  return ALL_MARKET_HOLIDAYS.find((holiday) => holiday.date === date) || null;
}

/**
 * Check if market is closed on a specific date
 */
export function isMarketClosed(date: string): boolean {
  const holiday = getMarketHoliday(date);
  return holiday?.type === 'closed';
}

/**
 * Check if market closes early on a specific date
 */
export function isEarlyClose(date: string): boolean {
  const holiday = getMarketHoliday(date);
  return holiday?.type === 'early-close';
}

/**
 * Get market status for a specific date
 */
export function getMarketStatus(date: string): {
  isOpen: boolean;
  isEarlyClose: boolean;
  holiday: MarketHoliday | null;
} {
  const holiday = getMarketHoliday(date);

  if (!holiday) {
    // Check if it's a weekend
    const dayOfWeek = new Date(date).getDay();
    const isWeekend = dayOfWeek === 0 || dayOfWeek === 6;

    return {
      isOpen: !isWeekend,
      isEarlyClose: false,
      holiday: null,
    };
  }

  return {
    isOpen: false,
    isEarlyClose: holiday.type === 'early-close',
    holiday,
  };
}
