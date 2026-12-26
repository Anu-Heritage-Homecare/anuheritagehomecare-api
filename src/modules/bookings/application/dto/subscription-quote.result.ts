import { Currency } from '@shared/domain/currency.enum';
import { CarePlanType } from '@modules/care-plans/domain/care-plan-type.enum';
import { SubscriptionPriceBreakdown } from '@modules/care-plans/domain/pricing/pricing-policy';

/** The server computed monthly price breakdown shown before subscribing. */
export interface SubscriptionQuoteResult {
  planType: CarePlanType;
  currency: Currency;
  contractedHours: number;
  hourlyRateMinor: number;
  grossHoursMinor: number;
  discountMinor: number;
  netHoursMinor: number;
  managementFeeMinor: number;
  totalMinor: number;
  quoteRequired: boolean;
}

export function toSubscriptionQuoteResult(
  planType: CarePlanType,
  currency: Currency,
  breakdown: SubscriptionPriceBreakdown,
): SubscriptionQuoteResult {
  return {
    planType,
    currency,
    contractedHours: breakdown.contractedHours,
    hourlyRateMinor: breakdown.hourlyRateMinor,
    grossHoursMinor: breakdown.grossHoursMinor,
    discountMinor: breakdown.discountMinor,
    netHoursMinor: breakdown.netHoursMinor,
    managementFeeMinor: breakdown.managementFeeMinor,
    totalMinor: breakdown.totalMinor,
    quoteRequired: breakdown.quoteRequired,
  };
}
