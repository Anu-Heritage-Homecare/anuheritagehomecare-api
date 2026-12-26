import { Inject, Injectable } from '@nestjs/common';
import {
  SUBSCRIPTION_OPS_REPOSITORY,
  SubscriptionOpsRepository,
} from '@modules/subscription-management/domain/subscription-ops.repository';
import { SubscriptionHoursLedger } from '../../application/ports/subscription-hours-ledger.port';

/**
 * Draws delivered hours down from the subscription operational overlay's hours
 * ledger. Skips a subscription with no overlay or no hours allocation, since there
 * is nothing to meter.
 */
@Injectable()
export class SubscriptionOpsHoursLedger implements SubscriptionHoursLedger {
  constructor(
    @Inject(SUBSCRIPTION_OPS_REPOSITORY) private readonly overlays: SubscriptionOpsRepository,
  ) {}

  async consume(subscriptionId: string, deltaTenths: number, now: Date): Promise<void> {
    const overlay = await this.overlays.findBySubscriptionId(subscriptionId);
    if (overlay === null || overlay.flexAllocatedTenths === null) {
      return;
    }
    overlay.consumeHours(deltaTenths, now);
    await this.overlays.save(overlay);
  }
}
