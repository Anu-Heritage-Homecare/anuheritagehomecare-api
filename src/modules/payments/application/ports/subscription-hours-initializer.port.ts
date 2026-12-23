/**
 * Opens a newly active subscription's hours cycle from its contracted hours, so
 * the balance is metered from activation. A no op when the plan has no contracted
 * hours or a cycle is already open.
 */
export interface SubscriptionHoursInitializer {
  openCycle(
    subscriptionId: string,
    contractedHours: number | null,
    startDate: Date,
    now: Date,
  ): Promise<void>;
}

export const SUBSCRIPTION_HOURS_INITIALIZER = Symbol('SUBSCRIPTION_HOURS_INITIALIZER');
