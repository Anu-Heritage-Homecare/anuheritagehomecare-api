import { CarePlanType } from '../care-plan-type.enum';

const DAY_MS = 24 * 60 * 60 * 1000;

/** The provisional comprehensive assessment fee settings (FR-01.04). Market specific. */
export interface AssessmentConfig {
  /** The prepaid assessment fee, in minor units. */
  feeMinor: number;
  /** Days within which the fee is credited toward a first eligible subscription. */
  creditWindowDays: number;
}

/**
 * Whether a plan requires (and so can credit) a comprehensive assessment
 * (FR-01.04). Standard, Premium, Live in and Customized require one; the Flexible
 * pay as you go plan is assessed as needed and is never credited.
 */
export function requiresAssessment(planType: CarePlanType): boolean {
  return planType !== CarePlanType.Flexible;
}

/**
 * The assessment fee credited toward a subscription (FR-01.04): the full fee is
 * credited to the first eligible subscription that starts within the credit window
 * of the assessment payment. Nothing is credited to the Flexible plan, once the
 * credit has already been used, or outside the window. The caller passes
 * `alreadyCredited` because "first eligible subscription" is a per customer fact.
 */
export function assessmentCreditMinor(params: {
  assessmentPaidAt: Date;
  subscriptionStartAt: Date;
  planType: CarePlanType;
  alreadyCredited: boolean;
  config: AssessmentConfig;
}): number {
  if (params.alreadyCredited || !requiresAssessment(params.planType)) {
    return 0;
  }
  const dayStart = (d: Date): number =>
    Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
  const daysAfter = Math.floor(
    (dayStart(params.subscriptionStartAt) - dayStart(params.assessmentPaidAt)) / DAY_MS,
  );
  if (daysAfter < 0 || daysAfter > params.config.creditWindowDays) {
    return 0;
  }
  return params.config.feeMinor;
}
