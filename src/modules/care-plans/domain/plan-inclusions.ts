import { CarePlanType } from './care-plan-type.enum';

/**
 * Structured plan inclusions (FR-01.01): what each package includes, as discrete
 * items rather than free text. Core items are included in every package; Premium
 * adds its enhanced care. The monthly family video consultation and the monthly
 * nurse wellness visit named in the FR are intentionally omitted until those
 * features exist (the video consultation is a deferred feature; the nurse visit is
 * gated on licensed service readiness).
 *
 * shortcut: inclusions held as a code constant (there is no admin editor for them
 * yet); move to catalog configuration when the admin Care Plans editor needs them.
 */
const CORE_INCLUSIONS: readonly string[] = [
  'Core app access',
  'Safety monitoring',
  'Daily care reports',
  'Appropriately qualified caregivers',
];

const PREMIUM_EXTRAS: readonly string[] = [
  'Dedicated care coordinator',
  'Weekly personalized report',
  'Reassessment',
  'Priority nonurgent replacement',
  'Specialized dementia support',
  'Appointment and discharge coordination',
];

/** The inclusions for each package, core items first. */
export const PLAN_INCLUSIONS: Record<CarePlanType, readonly string[]> = {
  [CarePlanType.Flexible]: CORE_INCLUSIONS,
  [CarePlanType.StandardMonthly]: CORE_INCLUSIONS,
  [CarePlanType.Premium]: [...CORE_INCLUSIONS, ...PREMIUM_EXTRAS],
  [CarePlanType.LiveIn]: CORE_INCLUSIONS,
  [CarePlanType.Customized]: CORE_INCLUSIONS,
};

/** The inclusions for a package as a fresh array. */
export function inclusionsForPlan(type: CarePlanType): string[] {
  return [...PLAN_INCLUSIONS[type]];
}
