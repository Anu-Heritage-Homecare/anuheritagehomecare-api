import { Inject, Injectable } from '@nestjs/common';
import { ID_GENERATOR, IdGenerator } from '@shared/application/ports/id-generator.port';
import { anchoredMonthlyPeriod } from '@modules/care-plans/domain/pricing/billing-schedule';
import { SubscriptionOps } from '@modules/subscription-management/domain/subscription-ops.entity';
import {
  SUBSCRIPTION_OPS_REPOSITORY,
  SubscriptionOpsRepository,
} from '@modules/subscription-management/domain/subscription-ops.repository';
import { SubscriptionHoursInitializer } from '../../application/ports/subscription-hours-initializer.port';

/**
 * Opens the subscription operational overlay's hours cycle from the contracted
 * hours on first activation: the allocation is the contracted hours and the cycle
 * ends at the current anniversary period. Skips a plan with no contracted hours or
 * a subscription whose cycle is already open, so a re activation never reseeds.
 */
@Injectable()
export class SubscriptionOpsHoursInitializer implements SubscriptionHoursInitializer {
  constructor(
    @Inject(SUBSCRIPTION_OPS_REPOSITORY) private readonly overlays: SubscriptionOpsRepository,
    @Inject(ID_GENERATOR) private readonly ids: IdGenerator,
  ) {}

  async openCycle(
    subscriptionId: string,
    contractedHours: number | null,
    startDate: Date,
    now: Date,
  ): Promise<void> {
    if (contractedHours === null || contractedHours <= 0) {
      return;
    }
    let overlay = await this.overlays.findBySubscriptionId(subscriptionId);
    if (overlay !== null && overlay.flexAllocatedTenths !== null) {
      return;
    }
    if (overlay === null) {
      overlay = SubscriptionOps.create({ id: this.ids.generate(), subscriptionId, now });
    }
    const { periodEnd } = anchoredMonthlyPeriod(startDate, now);
    overlay.openCycle(contractedHours * 10, periodEnd, now);
    await this.overlays.save(overlay);
  }
}
