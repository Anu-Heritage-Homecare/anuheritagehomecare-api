import {
  anchoredMonthlyPeriod,
  nextAnchoredMonthly,
} from '@modules/care-plans/domain/pricing/billing-schedule';

export function startOfUtcDay(date: Date): Date {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
}

export function toIsoDate(date: Date): string {
  return date.toISOString().slice(0, 10);
}

/**
 * The next monthly anniversary of `start` strictly after `reference`. Used to
 * derive the next payment date, since the provider owns the real recurring
 * schedule and we only display when the next charge falls. Anchor preserving and
 * month end clamped (FR-01.05) via the shared schedule.
 */
export function nextMonthlyDate(start: Date, reference: Date): Date {
  return nextAnchoredMonthly(startOfUtcDay(start), startOfUtcDay(reference));
}

/** The monthly period anchored on `start` that contains `reference`. */
export function monthlyPeriodContaining(
  start: Date,
  reference: Date,
): { periodStart: Date; periodEnd: Date } {
  return anchoredMonthlyPeriod(startOfUtcDay(start), startOfUtcDay(reference));
}

export function isSameUtcMonth(a: Date, b: Date): boolean {
  return a.getUTCFullYear() === b.getUTCFullYear() && a.getUTCMonth() === b.getUTCMonth();
}
