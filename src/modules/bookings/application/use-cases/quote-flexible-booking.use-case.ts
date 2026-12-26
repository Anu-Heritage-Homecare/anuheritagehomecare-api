import { Inject, Injectable } from '@nestjs/common';
import { Currency } from '@shared/domain/currency.enum';
import { NotFoundDomainException, ValidationException } from '@shared/domain/domain-exception';
import {
  CARE_PLAN_REPOSITORY,
  CarePlanRepository,
} from '@modules/care-plans/domain/care-plan.repository';
import { CarePlanType } from '@modules/care-plans/domain/care-plan-type.enum';
import { pricingConfigForCurrency } from '@modules/care-plans/domain/pricing/anu-pricing.config';
import {
  FlexibleRateOption,
  priceFlexibleBooking,
} from '@modules/care-plans/domain/pricing/pricing-policy';
import { BookingPrice } from '../../domain/value-objects/booking-price.vo';
import { BookingQuoteResult, toBookingQuoteResult } from '../dto/booking-quote.result';

export interface QuoteFlexibleBookingQuery {
  currency: Currency;
  planType: CarePlanType;
  rateOption: FlexibleRateOption;
  hours: number;
}

/**
 * Use case: price the selected hourly plan for the owner's market without
 * persisting anything. Powers the booking summary screen, pricing the same plan
 * the booking would, so the price the user sees matches the booking that is
 * created. Server authoritative; rejects a monthly plan.
 */
@Injectable()
export class QuoteFlexibleBookingUseCase {
  constructor(@Inject(CARE_PLAN_REPOSITORY) private readonly plans: CarePlanRepository) {}

  async execute(query: QuoteFlexibleBookingQuery): Promise<BookingQuoteResult> {
    const plan = await this.plans.findByType(query.planType);
    if (plan === null || !plan.active) {
      throw new NotFoundDomainException('The selected plan is not available');
    }
    if (!plan.isHourly) {
      throw new ValidationException(
        'That plan is a monthly subscription; subscribe to it instead of booking hourly',
      );
    }

    // A market with configured figures (Nigeria) prices every rate option through
    // the engine: standard hourly bills the chosen hours, the session options are
    // all in fixed length figures, and the 24h option is flagged quote required.
    const config = pricingConfigForCurrency(query.currency);
    if (config !== null) {
      const breakdown = priceFlexibleBooking(query.rateOption, query.hours, config);
      plan.assertHoursAllowed(breakdown.hours);
      return {
        hours: breakdown.hours,
        currency: query.currency,
        rateOption: breakdown.rateOption,
        hourlyRateMinor: config.hourlyRateMinor,
        subtotalMinor: breakdown.subtotalMinor,
        serviceFeeMinor: 0,
        totalMinor: breakdown.subtotalMinor,
        quoteRequired: breakdown.quoteRequired,
      };
    }

    // A market with no configured figures (United States) offers only standard
    // hourly at the catalog price; the session options have no figures yet.
    if (query.rateOption !== FlexibleRateOption.StandardHourly) {
      throw new ValidationException('That rate option is not offered in your market');
    }
    plan.assertHoursAllowed(query.hours);
    const price = plan.priceFor(query.currency);
    if (price === null) {
      throw new ValidationException('The selected plan is not offered in your currency');
    }
    return toBookingQuoteResult(
      BookingPrice.compute(price.unitAmount, price.serviceFee, query.hours),
      FlexibleRateOption.StandardHourly,
    );
  }
}
