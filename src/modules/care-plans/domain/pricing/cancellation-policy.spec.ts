import { ANU_CANCELLATION } from './anu-pricing.config';
import {
  CancelledBy,
  cancellationChargeMinor,
  cancellationFeeBps,
  refundBreakdown,
} from './cancellation-policy';

const config = ANU_CANCELLATION;

describe('cancellation policy (FR-01.07)', () => {
  describe('cancellation fee tiers', () => {
    it('is free with 24 hours or more notice', () => {
      expect(cancellationFeeBps({ cancelledBy: CancelledBy.Customer, hoursBeforeStart: 48 })).toBe(
        0,
      );
      expect(cancellationFeeBps({ cancelledBy: CancelledBy.Customer, hoursBeforeStart: 24 })).toBe(
        0,
      );
    });

    it('charges 25 percent from 12 to under 24 hours', () => {
      expect(cancellationFeeBps({ cancelledBy: CancelledBy.Customer, hoursBeforeStart: 23 })).toBe(
        2_500,
      );
      expect(cancellationFeeBps({ cancelledBy: CancelledBy.Customer, hoursBeforeStart: 12 })).toBe(
        2_500,
      );
    });

    it('charges 50 percent from 2 to under 12 hours', () => {
      expect(cancellationFeeBps({ cancelledBy: CancelledBy.Customer, hoursBeforeStart: 11 })).toBe(
        5_000,
      );
      expect(cancellationFeeBps({ cancelledBy: CancelledBy.Customer, hoursBeforeStart: 2 })).toBe(
        5_000,
      );
    });

    it('charges 100 percent under 2 hours or on no access at arrival', () => {
      expect(cancellationFeeBps({ cancelledBy: CancelledBy.Customer, hoursBeforeStart: 1 })).toBe(
        10_000,
      );
      expect(
        cancellationFeeBps({
          cancelledBy: CancelledBy.Customer,
          hoursBeforeStart: 48,
          noAccessOnArrival: true,
        }),
      ).toBe(10_000);
    });

    it('never charges the customer for a provider cancellation', () => {
      expect(cancellationFeeBps({ cancelledBy: CancelledBy.Provider, hoursBeforeStart: 0 })).toBe(
        0,
      );
    });
  });

  describe('cancellation charge', () => {
    it('applies the tier to the booked value', () => {
      expect(
        cancellationChargeMinor(1_500_000, {
          cancelledBy: CancelledBy.Customer,
          hoursBeforeStart: 11,
        }),
      ).toBe(750_000);
    });
  });

  describe('refund', () => {
    it('returns unused value less charges less the 5 percent admin fee', () => {
      const result = refundBreakdown({
        unusedEligibleMinor: 2_000_000,
        cancellationChargeMinor: 750_000,
        waiveAdminFee: false,
        config,
      });
      expect(result.adminFeeMinor).toBe(62_500);
      expect(result.refundMinor).toBe(1_187_500);
    });

    it('caps the admin fee at 10,000 naira', () => {
      const result = refundBreakdown({
        unusedEligibleMinor: 50_000_000,
        cancellationChargeMinor: 0,
        waiveAdminFee: false,
        config,
      });
      expect(result.adminFeeMinor).toBe(1_000_000);
      expect(result.refundMinor).toBe(49_000_000);
    });

    it('waives the admin fee for death, medical or provider failure', () => {
      const result = refundBreakdown({
        unusedEligibleMinor: 2_000_000,
        cancellationChargeMinor: 0,
        waiveAdminFee: true,
        config,
      });
      expect(result.adminFeeMinor).toBe(0);
      expect(result.refundMinor).toBe(2_000_000);
    });

    it('never refunds below zero when charges exceed the unused value', () => {
      const result = refundBreakdown({
        unusedEligibleMinor: 500_000,
        cancellationChargeMinor: 750_000,
        waiveAdminFee: false,
        config,
      });
      expect(result.refundMinor).toBe(0);
      expect(result.adminFeeMinor).toBe(0);
    });
  });
});
