/**
 * Port to draw delivered hours down from a subscription's hours ledger when a
 * visit completes. A no op when the subscription is not metered by hours.
 */
export interface SubscriptionHoursLedger {
  consume(subscriptionId: string, deltaTenths: number, now: Date): Promise<void>;
}

export const SUBSCRIPTION_HOURS_LEDGER = Symbol('SUBSCRIPTION_HOURS_LEDGER');
