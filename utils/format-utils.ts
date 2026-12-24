/**
 * Compact KPI dollar amount: "$742", "$8.4k", "$8.1M". The sign comes out in
 * front of the $ ("-$5.9k") so callers can prefix "+" for the positive case.
 * k/M keep one decimal, truncated — never rounds $999,960 up to "$1000.0k".
 */
export function formatKpiDollars(value: number): string {
  const abs = Math.abs(value);
  const formatted =
    abs >= 1_000_000
      ? `$${Math.floor(abs / 100_000) / 10}M`
      : abs >= 1_000
        ? `$${Math.floor(abs / 100) / 10}k`
        : `$${Math.floor(abs)}`;
  return value < 0 ? `-${formatted}` : formatted;
}

/**
 * Signed dollar amount for P&L: "+$12", "-$12", "$0". The sign comes before
 * the $ (never "$-12") and an amount that rounds to zero is unsigned (never
 * "-$0" or "+$0.00"). `decimals` 0 for KPI tiles, 2 for trade rows.
 */
export function formatSignedDollars(value: number, decimals = 0): string {
  const rounded = Number(value.toFixed(decimals));
  const body = `$${Math.abs(rounded).toFixed(decimals)}`;
  if (rounded === 0 || !Number.isFinite(rounded)) return body;
  return `${rounded < 0 ? '-' : '+'}${body}`;
}

export function formatBarInterval(interval: number | string | null | undefined): string | null {
  const minutes = typeof interval === 'string' ? Number(interval) : interval;
  if (minutes == null || !Number.isFinite(minutes) || minutes <= 0) return null;
  if (minutes % 1440 === 0) return minutes === 1440 ? 'daily bars' : `${minutes / 1440}D bars`;
  if (minutes % 60 === 0) return `${minutes / 60}h bars`;
  return `${minutes}m bars`;
}
