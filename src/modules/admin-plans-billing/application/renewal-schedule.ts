import { nextAnchoredMonthly } from '@modules/care-plans/domain/pricing/billing-schedule';

/**
 * The next monthly billing date strictly after `now`, keeping the day and time of
 * day of the original start date. Subscriptions bill on a monthly cadence anchored
 * to their start date; there is no stored renewal date, so it is derived here.
 * Anchor preserving and month end clamped (FR-01.05) via the shared schedule.
 */
export function nextMonthlyRenewal(startDate: Date, now: Date): Date {
  return nextAnchoredMonthly(startDate, now);
}
