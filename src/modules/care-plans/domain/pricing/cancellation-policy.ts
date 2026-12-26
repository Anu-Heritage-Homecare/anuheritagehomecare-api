/** Who initiated a cancellation; a provider cancellation never charges the customer. */
export enum CancelledBy {
  Customer = 'CUSTOMER',
  Provider = 'PROVIDER',
}

/** The provisional refund administration fee settings (FR-01.07). Market specific. */
export interface CancellationConfig {
  /** Voluntary administration fee on a refund, in basis points. */
  adminFeeBps: number;
  /** The cap on the administration fee, in minor units. */
  adminFeeCapMinor: number;
}

/** The server computed refund breakdown of a cancellation (FR-01.07). */
export interface RefundBreakdown {
  /** Unused, refund eligible prepaid value before any deduction. */
  unusedEligibleMinor: number;
  /** Valid cancellation charges withheld from the refund. */
  cancellationChargeMinor: number;
  /** The administration fee withheld (0 when waived). */
  adminFeeMinor: number;
  /** What is returned to the customer: unused value less charges less the fee. */
  refundMinor: number;
}

/**
 * The customer cancellation fee for a scheduled visit, in basis points of the
 * booked value, by notice given (FR-01.07): 24h or more free, 12 to under 24h
 * 25 percent, 2 to under 12h 50 percent, under 2h or no access on arrival 100
 * percent. A provider (office or caregiver) cancellation never charges the
 * customer.
 */
export function cancellationFeeBps(params: {
  cancelledBy: CancelledBy;
  hoursBeforeStart: number;
  noAccessOnArrival?: boolean;
}): number {
  if (params.cancelledBy === CancelledBy.Provider) {
    return 0;
  }
  if (params.noAccessOnArrival === true) {
    return 10_000;
  }
  if (params.hoursBeforeStart >= 24) {
    return 0;
  }
  if (params.hoursBeforeStart >= 12) {
    return 2_500;
  }
  if (params.hoursBeforeStart >= 2) {
    return 5_000;
  }
  return 10_000;
}

/**
 * The cancellation charge in minor units: the fee tier applied to the booked
 * value. The booked value already reflects any discount or minimum, so charging a
 * share of it preserves them (FR-01.07).
 */
export function cancellationChargeMinor(
  bookedValueMinor: number,
  params: Parameters<typeof cancellationFeeBps>[0],
): number {
  return Math.round((bookedValueMinor * cancellationFeeBps(params)) / 10_000);
}

/**
 * The refund of unused prepaid value on cancellation (FR-01.07): the unused
 * eligible value less valid cancellation charges, then less a voluntary
 * administration fee (a share of the net, capped). The fee is waived for death,
 * qualifying medical circumstances or provider failure; the caller decides
 * eligibility and passes `waiveAdminFee`.
 */
export function refundBreakdown(params: {
  unusedEligibleMinor: number;
  cancellationChargeMinor: number;
  waiveAdminFee: boolean;
  config: CancellationConfig;
}): RefundBreakdown {
  const net = Math.max(0, params.unusedEligibleMinor - params.cancellationChargeMinor);
  const adminFeeMinor = params.waiveAdminFee
    ? 0
    : Math.min(
        Math.round((net * params.config.adminFeeBps) / 10_000),
        params.config.adminFeeCapMinor,
      );
  return {
    unusedEligibleMinor: params.unusedEligibleMinor,
    cancellationChargeMinor: params.cancellationChargeMinor,
    adminFeeMinor,
    refundMinor: Math.max(0, net - adminFeeMinor),
  };
}
