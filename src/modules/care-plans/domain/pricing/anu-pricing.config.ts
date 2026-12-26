import { Currency } from '@shared/domain/currency.enum';
import { CarePlanType } from '../care-plan-type.enum';
import { AssessmentConfig } from './assessment-policy';
import { BillingRules } from './billing-schedule';
import { CancellationConfig } from './cancellation-policy';
import { HourlyPricingConfig } from './pricing-policy';

/**
 * The client's provisional Nigeria pricing (FR-01.02 and FR-01.03), in kobo.
 * Every figure here is flagged "provisional" by the client and must be validated
 * before production, so it is grouped in one effective dated block.
 *
 * shortcut: provisional figures held in code; move to effective dated database
 * configuration before launch (the client mandates effective dated pricing for
 * all rates and thresholds). The United States market has no client figures yet,
 * so it is intentionally absent and quoting in USD is declined until supplied.
 */
const NGN_PRICING: HourlyPricingConfig = {
  // Daytime base rate: 2,500 naira per hour.
  hourlyRateMinor: 250_000,
  // One hour minimum: 4,000 naira.
  oneHourMinimumMinor: 400_000,
  // Marginal hourly discount, Standard and Premium only (3 / 5 / 8 / 10 / 12 / 15 percent).
  discountBands: [
    { throughHours: 20, bps: 300 },
    { throughHours: 40, bps: 500 },
    { throughHours: 80, bps: 800 },
    { throughHours: 120, bps: 1_000 },
    { throughHours: 159, bps: 1_200 },
    { throughHours: Number.POSITIVE_INFINITY, bps: 1_500 },
  ],
  // Premium monthly management fee by contracted hours tier (35k to 60k naira).
  premiumManagementFeeBands: [
    { minHours: 20, maxHours: 39, feeMinor: 3_500_000 },
    { minHours: 40, maxHours: 79, feeMinor: 4_000_000 },
    { minHours: 80, maxHours: 119, feeMinor: 4_500_000 },
    { minHours: 120, maxHours: 159, feeMinor: 5_000_000 },
    { minHours: 160, maxHours: 199, feeMinor: 5_500_000 },
    { minHours: 200, maxHours: null, feeMinor: 6_000_000 },
  ],
  premiumMinimumHours: 20,
  // Overnight sleep in cover: 12h for 15,000 naira (a reduced 1,250/hour rate).
  sleepIn: { hours: 12, priceMinor: 1_500_000, quoteRequired: false },
  // Active overnight cover: 12h for 30,000 naira.
  activeOvernight: { hours: 12, priceMinor: 3_000_000, quoteRequired: false },
  // Continuous 24h rotating cover: from 60,000 naira, confirmed by the office.
  continuous24h: { hours: 24, priceMinor: 6_000_000, quoteRequired: true },
};

/** The pricing config for a market, or null where no figures are configured yet. */
export function pricingConfigForCurrency(currency: Currency): HourlyPricingConfig | null {
  return currency === Currency.NigerianNaira ? NGN_PRICING : null;
}

/**
 * The provisional billing cadence rules (FR-01.05): rollover entitlement per plan
 * (Standard 20 percent, Premium 40 percent of contracted hours) and the Flexible
 * block validity bands. Market agnostic. Provisional, so held here in one place.
 *
 * shortcut: provisional figures in code; move to effective dated database
 * configuration before launch, as with the pricing figures above.
 */
export const ANU_BILLING_RULES: BillingRules = {
  rolloverBps: {
    [CarePlanType.StandardMonthly]: 2_000,
    [CarePlanType.Premium]: 4_000,
  },
  flexibleBlockValidity: [
    { minHours: 10, maxHours: 19, days: 30 },
    { minHours: 20, maxHours: 39, days: 60 },
    { minHours: 40, maxHours: 79, days: 90 },
    { minHours: 80, maxHours: 119, days: 180 },
    { minHours: 120, maxHours: null, days: 365 },
  ],
};

/**
 * The provisional refund administration fee (FR-01.07): a voluntary 5 percent of
 * the net refund, capped at 10,000 naira (in kobo). Nigeria figures; the United
 * States has no figure yet.
 *
 * shortcut: provisional figure in code; move to effective dated database
 * configuration before launch, as with the pricing figures above.
 */
export const ANU_CANCELLATION: CancellationConfig = {
  adminFeeBps: 500,
  adminFeeCapMinor: 1_000_000,
};

/**
 * The provisional comprehensive assessment fee (FR-01.04): 15,000 naira (in kobo)
 * prepaid, credited in full toward the first eligible subscription that starts
 * within 30 days. Nigeria figures; the United States has no figure yet.
 *
 * shortcut: provisional figure in code; move to effective dated database
 * configuration before launch, as with the pricing figures above.
 */
export const ANU_ASSESSMENT: AssessmentConfig = {
  feeMinor: 1_500_000,
  creditWindowDays: 30,
};
