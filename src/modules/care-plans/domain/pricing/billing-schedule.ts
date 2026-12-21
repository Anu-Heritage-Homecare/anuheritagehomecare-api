import { CarePlanType } from '../care-plan-type.enum';

const DAY_MS = 24 * 60 * 60 * 1000;

/** One Flexible block validity band: how long a prepaid block of hours stays usable. */
export interface FlexibleBlockBand {
  minHours: number;
  /** Inclusive upper bound; null for the open ended top band. */
  maxHours: number | null;
  days: number;
}

/**
 * The configurable, provisional billing cadence rules (FR-01.05): the rollover
 * entitlement per plan, the Flexible block validity bands, and the reminder
 * offsets. Kept as data the caller supplies so the policy stays pure and the
 * figures live in one effective dated place.
 */
export interface BillingRules {
  /** Rollover entitlement in basis points of contracted hours, by plan. */
  rolloverBps: Partial<Record<CarePlanType, number>>;
  /** Flexible block validity bands, ascending by hours. */
  flexibleBlockValidity: FlexibleBlockBand[];
}

/** The number of days in a UTC month (monthIndex may be out of 0..11; it normalises). */
export function daysInUtcMonth(year: number, monthIndex: number): number {
  return new Date(Date.UTC(year, monthIndex + 1, 0)).getUTCDate();
}

/**
 * The anchor date shifted by whole months, preserving the original anchor's
 * day of month (and time of day) and clamping it to the last day of a shorter
 * target month (FR-01.05: clamp 29 to 31, preserve the original anchor). Always
 * computed from the original anchor, never from a previously clamped result, so
 * a short month never permanently pulls the anchor earlier.
 */
export function addAnchoredMonths(anchor: Date, months: number): Date {
  const targetMonth = anchor.getUTCMonth() + months;
  const day = Math.min(anchor.getUTCDate(), daysInUtcMonth(anchor.getUTCFullYear(), targetMonth));
  return new Date(
    Date.UTC(
      anchor.getUTCFullYear(),
      targetMonth,
      day,
      anchor.getUTCHours(),
      anchor.getUTCMinutes(),
      anchor.getUTCSeconds(),
      anchor.getUTCMilliseconds(),
    ),
  );
}

/** The next anniversary of `anchor` strictly after `reference`, anchor preserving. */
export function nextAnchoredMonthly(anchor: Date, reference: Date): Date {
  let index = 0;
  let candidate = addAnchoredMonths(anchor, 0);
  while (candidate.getTime() <= reference.getTime()) {
    index += 1;
    candidate = addAnchoredMonths(anchor, index);
  }
  return candidate;
}

/** The monthly period anchored on `anchor` that contains `reference`, anchor preserving. */
export function anchoredMonthlyPeriod(
  anchor: Date,
  reference: Date,
): { periodStart: Date; periodEnd: Date } {
  let index = 0;
  while (addAnchoredMonths(anchor, index + 1).getTime() <= reference.getTime()) {
    index += 1;
  }
  const periodStart = addAnchoredMonths(anchor, index);
  const periodEnd = new Date(addAnchoredMonths(anchor, index + 1).getTime() - DAY_MS);
  return { periodStart, periodEnd };
}

/**
 * The hours that roll over into the next cycle: the plan's entitlement (a share
 * of contracted hours) capped by the unused balance (FR-01.05). Non subscription
 * plans and plans with no rollover entitlement roll nothing. Whole hours only.
 * The "next cycle only, oldest first, no repeated rollover" ordering is the
 * renewal processor's concern, not this figure.
 */
export function rolloverHours(
  planType: CarePlanType,
  contractedHours: number,
  unusedHours: number,
  rules: BillingRules,
): number {
  const bps = rules.rolloverBps[planType];
  if (bps === undefined || contractedHours <= 0 || unusedHours <= 0) {
    return 0;
  }
  const entitlement = Math.floor((contractedHours * bps) / 10_000);
  return Math.min(entitlement, unusedHours);
}

/** How many days a prepaid Flexible block of `hours` stays usable, or null below the smallest block. */
export function flexibleBlockValidityDays(hours: number, rules: BillingRules): number | null {
  const band = rules.flexibleBlockValidity.find(
    (b) => hours >= b.minHours && (b.maxHours === null || hours <= b.maxHours),
  );
  return band === undefined ? null : band.days;
}

/** The expiry date of a Flexible block bought at `purchasedAt`, or null when it does not expire as a block. */
export function flexibleBlockExpiry(
  purchasedAt: Date,
  hours: number,
  rules: BillingRules,
): Date | null {
  const days = flexibleBlockValidityDays(hours, rules);
  return days === null ? null : new Date(purchasedAt.getTime() + days * DAY_MS);
}

/** A remaining balance at or below this share of the allocation is "low" (FR-01.05). */
export const LOW_BALANCE_THRESHOLD_BPS = 2_000;

/** Whether the remaining hours are at or below the low balance threshold of the allocation. */
export function isLowBalance(remaining: number, allocated: number): boolean {
  if (allocated <= 0) {
    return false;
  }
  return remaining * 10_000 <= allocated * LOW_BALANCE_THRESHOLD_BPS;
}

/** Days before a subscription payment is due to remind the family (FR-01.05). */
export const DUE_REMINDER_OFFSETS_DAYS: readonly number[] = [10, 5, 1];

/** Days before a Flexible block expires to remind the family (FR-01.05). */
export const BLOCK_EXPIRY_REMINDER_OFFSETS_DAYS: readonly number[] = [30, 7, 1];

/** The reminder dates for a due date, one per offset, earliest first. */
export function reminderDatesBefore(due: Date, offsetsDays: readonly number[]): Date[] {
  return [...offsetsDays]
    .sort((a, b) => b - a)
    .map((days) => new Date(due.getTime() - days * DAY_MS));
}

/** Management approved grace an existing customer may receive past a due date (FR-01.07). */
export const GRACE_DAYS = 3;

/** The overdue escalation stage of a subscription payment (FR-01.07). */
export enum GraceStage {
  /** Not yet overdue. */
  None = 'NONE',
  /** Day 1 past due: management alert. */
  Day1ManagementAlert = 'DAY_1_MANAGEMENT_ALERT',
  /** Day 2 past due: coordinator escalation. */
  Day2CoordinatorEscalation = 'DAY_2_COORDINATOR_ESCALATION',
  /** Day 3 past due: review. */
  Day3Review = 'DAY_3_REVIEW',
  /** Past the grace window: restrict new routine bookings. */
  Expired = 'EXPIRED',
}

/** The last day of the grace window: the due date plus the grace days. */
export function graceExpiry(dueDate: Date): Date {
  return new Date(dueDate.getTime() + GRACE_DAYS * DAY_MS);
}

/** The overdue escalation stage at `now` for a payment due on `dueDate` (FR-01.07). */
export function graceEscalationStage(dueDate: Date, now: Date): GraceStage {
  const dayStart = (d: Date): number =>
    Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
  const daysOverdue = Math.floor((dayStart(now) - dayStart(dueDate)) / DAY_MS);
  if (daysOverdue <= 0) {
    return GraceStage.None;
  }
  if (daysOverdue === 1) {
    return GraceStage.Day1ManagementAlert;
  }
  if (daysOverdue === 2) {
    return GraceStage.Day2CoordinatorEscalation;
  }
  if (daysOverdue === 3) {
    return GraceStage.Day3Review;
  }
  return GraceStage.Expired;
}
