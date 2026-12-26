import { Inject, Injectable } from '@nestjs/common';
import { CarePlanType } from '@modules/care-plans/domain/care-plan-type.enum';
import {
  CARE_PLAN_REPOSITORY,
  CarePlanRepository,
} from '@modules/care-plans/domain/care-plan.repository';
import { pricingConfigForCurrency } from '@modules/care-plans/domain/pricing/anu-pricing.config';
import { priceMonthlySubscription } from '@modules/care-plans/domain/pricing/pricing-policy';
import {
  SUBSCRIPTION_REPOSITORY,
  SubscriptionRepository,
} from '@modules/bookings/domain/subscription.repository';
import { CLOCK, Clock } from '@shared/application/ports/clock.port';
import { Currency } from '@shared/domain/currency.enum';
import { NotFoundDomainException, ValidationException } from '@shared/domain/domain-exception';
import { Money } from '@shared/domain/money.vo';

interface ChangeSubscriptionPlanCommand {
  subscriptionId: string;
  planType: string;
}

/**
 * Admin action: move a subscription to a different monthly plan tier, snapshotting
 * the new plan's price in the subscription's own currency. Standard and Premium are
 * priced from the subscription's contracted hours through the pricing engine, the
 * same way the plan was first priced; everything else (or a market or subscription
 * with no hours figure) keeps the catalog price. Provider side plan change (Stripe
 * or Paystack) is handled separately by the payments context and is out of scope
 * for this record level change.
 */
@Injectable()
export class ChangeSubscriptionPlanUseCase {
  constructor(
    @Inject(SUBSCRIPTION_REPOSITORY) private readonly subscriptions: SubscriptionRepository,
    @Inject(CARE_PLAN_REPOSITORY) private readonly plans: CarePlanRepository,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  async execute(command: ChangeSubscriptionPlanCommand): Promise<void> {
    const subscription = await this.subscriptions.findById(command.subscriptionId);
    if (subscription === null) {
      throw new NotFoundDomainException('Subscription not found');
    }

    const planType = Object.values(CarePlanType).find(
      (value) => String(value) === command.planType,
    );
    if (planType === undefined || planType === CarePlanType.Flexible) {
      throw new ValidationException('The target plan must be a monthly subscription plan');
    }

    const plan = await this.plans.findByType(planType);
    if (plan === null) {
      throw new NotFoundDomainException('Care plan not found');
    }

    const currency = subscription.monthlyPrice.currency;
    const newPrice = this.resolvePrice(planType, currency, subscription.contractedHours, plan);
    subscription.changePlan(planType, newPrice, this.clock.now());
    await this.subscriptions.save(subscription);
  }

  private resolvePrice(
    planType: CarePlanType,
    currency: Currency,
    contractedHours: number | null,
    plan: { priceFor: (c: Currency) => { unitAmount: Money } | null },
  ): Money {
    const config = pricingConfigForCurrency(currency);
    if (
      config !== null &&
      contractedHours !== null &&
      (planType === CarePlanType.StandardMonthly || planType === CarePlanType.Premium)
    ) {
      const breakdown = priceMonthlySubscription(planType, contractedHours, config);
      if (breakdown.quoteRequired) {
        throw new ValidationException(
          'This plan needs an office quote for the contracted hours; contact support',
        );
      }
      return Money.fromMinor(breakdown.totalMinor, currency);
    }

    const price = plan.priceFor(currency);
    if (price === null) {
      throw new ValidationException('The plan has no price in the subscription currency');
    }
    return price.unitAmount;
  }
}
