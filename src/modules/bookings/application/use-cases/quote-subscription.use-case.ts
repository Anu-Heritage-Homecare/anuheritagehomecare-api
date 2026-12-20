import { Inject, Injectable } from '@nestjs/common';
import { Currency } from '@shared/domain/currency.enum';
import { NotFoundDomainException, ValidationException } from '@shared/domain/domain-exception';
import {
  CARE_PLAN_REPOSITORY,
  CarePlanRepository,
} from '@modules/care-plans/domain/care-plan.repository';
import { CarePlanType } from '@modules/care-plans/domain/care-plan-type.enum';
import { pricingConfigForCurrency } from '@modules/care-plans/domain/pricing/anu-pricing.config';
import { priceMonthlySubscription } from '@modules/care-plans/domain/pricing/pricing-policy';
import {
  SubscriptionQuoteResult,
  toSubscriptionQuoteResult,
} from '../dto/subscription-quote.result';

export interface QuoteSubscriptionQuery {
  currency: Currency;
  planType: CarePlanType;
  contractedHours: number;
}

/**
 * Use case: price a monthly plan (Standard or Premium) by its contracted hours
 * for the owner's market, without persisting anything. Powers the subscribe
 * summary screen the same way the Flexible quote powers the booking summary, so
 * the price the family sees is the server authoritative one. Live in is quoted
 * after an assessment, so it returns a "quote required" breakdown.
 */
@Injectable()
export class QuoteSubscriptionUseCase {
  constructor(@Inject(CARE_PLAN_REPOSITORY) private readonly plans: CarePlanRepository) {}

  async execute(query: QuoteSubscriptionQuery): Promise<SubscriptionQuoteResult> {
    if (!Number.isInteger(query.contractedHours) || query.contractedHours <= 0) {
      throw new ValidationException('Contracted hours must be a positive whole number');
    }

    const plan = await this.plans.findByType(query.planType);
    if (plan === null || !plan.active) {
      throw new NotFoundDomainException('The selected plan is not available');
    }
    if (plan.isHourly) {
      throw new ValidationException(
        'That plan is booked by the hour; use the booking quote instead',
      );
    }

    const config = pricingConfigForCurrency(query.currency);
    if (config === null) {
      throw new ValidationException('The selected plan is not offered in your currency');
    }

    // Live in (and any future customized tier) has no hours formula: it is quoted
    // after an in person assessment, so surface a quote required breakdown.
    if (
      query.planType !== CarePlanType.StandardMonthly &&
      query.planType !== CarePlanType.Premium
    ) {
      return {
        planType: query.planType,
        currency: query.currency,
        contractedHours: query.contractedHours,
        hourlyRateMinor: config.hourlyRateMinor,
        grossHoursMinor: 0,
        discountMinor: 0,
        netHoursMinor: 0,
        managementFeeMinor: 0,
        totalMinor: 0,
        quoteRequired: true,
      };
    }

    const breakdown = priceMonthlySubscription(query.planType, query.contractedHours, config);
    return toSubscriptionQuoteResult(query.planType, query.currency, breakdown);
  }
}
