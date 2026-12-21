import { CarePlanType } from '../care-plan-type.enum';
import { addAnchoredMonths } from './billing-schedule';

const DAY_MS = 24 * 60 * 60 * 1000;

const dayStart = (d: Date): number => Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());

/** A plan change classified by its effect on the monthly price (FR-01.06). */
export enum PlanChangeKind {
  Upgrade = 'UPGRADE',
  Downgrade = 'DOWNGRADE',
  Unchanged = 'UNCHANGED',
}

/** Classify a plan change: an upgrade costs more per month, a downgrade less. */
export function classifyPlanChange(
  oldMonthlyMinor: number,
  newMonthlyMinor: number,
): PlanChangeKind {
  if (newMonthlyMinor > oldMonthlyMinor) {
    return PlanChangeKind.Upgrade;
  }
  if (newMonthlyMinor < oldMonthlyMinor) {
    return PlanChangeKind.Downgrade;
  }
  return PlanChangeKind.Unchanged;
}

/**
 * The immediate proration charge for a mid cycle upgrade (FR-01.06): the price
 * difference for the days remaining in the current anniversary cycle. An upgrade
 * is prepaid immediately for the remainder of the cycle; a downgrade (or an
 * unchanged price) charges nothing now and takes effect at the next renewal. The
 * anniversary (cycle boundaries) is unchanged. `cycleEnd` is the next renewal date
 * (exclusive); use the anchored period from the billing schedule to derive it.
 */
export function prorationChargeMinor(params: {
  oldMonthlyMinor: number;
  newMonthlyMinor: number;
  cycleStart: Date;
  cycleEnd: Date;
  changeDate: Date;
}): number {
  if (params.newMonthlyMinor <= params.oldMonthlyMinor) {
    return 0;
  }
  const cycleDays = Math.round((dayStart(params.cycleEnd) - dayStart(params.cycleStart)) / DAY_MS);
  if (cycleDays <= 0) {
    return 0;
  }
  const remainingDays = Math.round(
    (dayStart(params.cycleEnd) - dayStart(params.changeDate)) / DAY_MS,
  );
  const clampedRemaining = Math.max(0, Math.min(remainingDays, cycleDays));
  const diff = params.newMonthlyMinor - params.oldMonthlyMinor;
  return Math.round((diff * clampedRemaining) / cycleDays);
}

/** The minimum consecutive days a pause may last (FR-01.06). */
export const PAUSE_MIN_DAYS = 7;

/** The maximum consecutive days a pause may last (FR-01.06). */
export const PAUSE_MAX_DAYS = 30;

/**
 * Months that must pass between pauses by plan (FR-01.06): Standard may pause once
 * every 6 months, Premium once every 3 months. Live in and custom are per contract,
 * so they have no fixed interval.
 */
export function pauseMinIntervalMonths(planType: CarePlanType): number | null {
  if (planType === CarePlanType.StandardMonthly) {
    return 6;
  }
  if (planType === CarePlanType.Premium) {
    return 3;
  }
  return null;
}

/** Whether a pause duration is within the allowed 7 to 30 consecutive days (FR-01.06). */
export function isValidPauseDuration(days: number): boolean {
  return Number.isInteger(days) && days >= PAUSE_MIN_DAYS && days <= PAUSE_MAX_DAYS;
}

/**
 * Whether the plan may be paused again at `now` given when it was last paused
 * (FR-01.06). A plan with no fixed interval, or one never paused, may pause.
 */
export function canPauseAgain(
  planType: CarePlanType,
  lastPausedAt: Date | null,
  now: Date,
): boolean {
  const months = pauseMinIntervalMonths(planType);
  if (months === null || lastPausedAt === null) {
    return true;
  }
  return addAnchoredMonths(lastPausedAt, months).getTime() <= now.getTime();
}
