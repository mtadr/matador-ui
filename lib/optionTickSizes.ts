export interface TickStep {
  /** Tick increment in dollars (a whole number of cents). */
  value: number;
  /** Upper bound (exclusive) this step applies below; absent on the last step. */
  threshold?: number;
}

export type TickSchedule = TickStep[];

const MIN_TICK = 0.01;
const MAX_TICK = 1;

function toNumber(raw: unknown): number {
  return typeof raw === 'number' ? raw : typeof raw === 'string' ? Number(raw) : NaN;
}

/** Whole cents between one penny and a dollar — anything else is not trusted. */
function isSaneTick(value: number): boolean {
  if (!Number.isFinite(value) || value < MIN_TICK || value > MAX_TICK) return false;
  return Math.abs(value * 100 - Math.round(value * 100)) < 1e-9;
}

function parseStep(raw: unknown): TickStep | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const value = toNumber(r.value);
  if (!isSaneTick(value)) return null;
  if (r.threshold === undefined || r.threshold === null) return { value };
  const threshold = toNumber(r.threshold);
  if (!Number.isFinite(threshold) || threshold <= 0) return null;
  return { value, threshold };
}

export function parseTickSchedule(raw: unknown): TickSchedule | null {
  if (!Array.isArray(raw) || raw.length === 0) return null;
  const steps: TickSchedule = [];
  for (const item of raw) {
    const step = parseStep(item);
    if (!step) return null;
    steps.push(step);
  }
  if (!steps.some((s) => s.threshold === undefined)) return null;
  return steps;
}

/** The tick a schedule assigns to `price`. */
export function tickForPrice(price: number, schedule: TickSchedule): number {
  const bounded = schedule
    .filter((s) => s.threshold !== undefined)
    .sort((a, b) => (a.threshold as number) - (b.threshold as number));
  const step = bounded.find((s) => price < (s.threshold as number));
  if (step) return step.value;
  return (schedule.find((s) => s.threshold === undefined) as TickStep).value;
}

export function coarsestTick(price: number, schedules: TickSchedule[]): number | null {
  if (schedules.length === 0) return null;
  return Math.max(...schedules.map((s) => tickForPrice(price, s)));
}

export function roundToIncrement(price: number, tick: number): number {
  const cents = Math.round(tick * 100);
  if (100 % cents === 0) {
    const perDollar = 100 / cents;
    return Math.round(price * perDollar) / perDollar;
  }
  return (Math.round((price * 100) / cents) * cents) / 100;
}
