import { Currency } from '@shared/domain/currency.enum';
import { pricingConfigForCurrency } from './anu-pricing.config';
import { CarePlanType } from '../care-plan-type.enum';
import {
  FlexibleRateOption,
  flexibleSubtotalMinor,
  marginalDiscountMinor,
  premiumManagementFeeMinor,
  priceFlexibleBooking,
  priceMonthlySubscription,
} from './pricing-policy';

const config = pricingConfigForCurrency(Currency.NigerianNaira)!;

describe('pricing policy (Nigeria figures)', () => {
  describe('marginal discount', () => {
    it('discounts the first band only inside its threshold', () => {
      // 20 hours at 2,500/hr = 50,000 naira; 3 percent = 1,500 naira (150,000 kobo).
      expect(marginalDiscountMinor(20, config.hourlyRateMinor, config.discountBands)).toBe(150_000);
    });

    it('applies each band marginally to the hours that fall inside it', () => {
      // 50 hours: 20@3% + 20@5% + 10@8% = 1,500 + 2,500 + 2,000 = 6,000 naira.
      expect(marginalDiscountMinor(50, config.hourlyRateMinor, config.discountBands)).toBe(600_000);
    });

    it('prices high volume across every band including the open top band', () => {
      // 200 hours: 20@3% + 20@5% + 40@8% + 40@10% + 39@12% + 41@15%.
      expect(marginalDiscountMinor(200, config.hourlyRateMinor, config.discountBands)).toBe(
        150_000 + 250_000 + 800_000 + 1_000_000 + 1_170_000 + 1_537_500,
      );
    });
  });

  describe('Premium management fee', () => {
    it('picks the tier for the contracted hours', () => {
      expect(premiumManagementFeeMinor(100, config.premiumManagementFeeBands)).toBe(4_500_000);
    });

    it('uses the open top tier at and above 200 hours', () => {
      expect(premiumManagementFeeMinor(260, config.premiumManagementFeeBands)).toBe(6_000_000);
    });

    it('returns null below the lowest tier', () => {
      expect(premiumManagementFeeMinor(10, config.premiumManagementFeeBands)).toBeNull();
    });
  });

  describe('Flexible subtotal', () => {
    it('floors a single hour at the one hour minimum', () => {
      // 1 hour would be 2,500 naira, floored to the 4,000 naira minimum.
      expect(flexibleSubtotalMinor(1, config)).toBe(400_000);
    });

    it('charges hours at the rate once above the minimum', () => {
      // 4 hours = 10,000 naira; the minimum does not bind.
      expect(flexibleSubtotalMinor(4, config)).toBe(1_000_000);
    });
  });

  describe('Flexible rate card', () => {
    it('bills standard hourly at the chosen hours', () => {
      const breakdown = priceFlexibleBooking(FlexibleRateOption.StandardHourly, 6, config);
      expect(breakdown).toEqual({
        rateOption: FlexibleRateOption.StandardHourly,
        hours: 6,
        subtotalMinor: 1_500_000,
        quoteRequired: false,
      });
    });

    it('prices a sleep in session at its fixed figure and 12 hour length', () => {
      // The requested 3 hours is ignored; the session is fixed at 12h / 15,000 naira.
      const breakdown = priceFlexibleBooking(FlexibleRateOption.SleepIn, 3, config);
      expect(breakdown).toEqual({
        rateOption: FlexibleRateOption.SleepIn,
        hours: 12,
        subtotalMinor: 1_500_000,
        quoteRequired: false,
      });
    });

    it('prices an active overnight session at 30,000 naira for 12 hours', () => {
      const breakdown = priceFlexibleBooking(FlexibleRateOption.ActiveOvernight, 12, config);
      expect(breakdown.subtotalMinor).toBe(3_000_000);
      expect(breakdown.hours).toBe(12);
      expect(breakdown.quoteRequired).toBe(false);
    });

    it('flags 24h continuous cover as a quoted "from" figure', () => {
      const breakdown = priceFlexibleBooking(FlexibleRateOption.Continuous24h, 24, config);
      expect(breakdown.subtotalMinor).toBe(6_000_000);
      expect(breakdown.hours).toBe(24);
      expect(breakdown.quoteRequired).toBe(true);
    });
  });

  describe('monthly subscription pricing', () => {
    it('prices a Standard plan as gross hours less the marginal discount, no fee', () => {
      const breakdown = priceMonthlySubscription(CarePlanType.StandardMonthly, 50, config);
      expect(breakdown.grossHoursMinor).toBe(12_500_000);
      expect(breakdown.discountMinor).toBe(600_000);
      expect(breakdown.netHoursMinor).toBe(11_900_000);
      expect(breakdown.managementFeeMinor).toBe(0);
      expect(breakdown.totalMinor).toBe(11_900_000);
      expect(breakdown.quoteRequired).toBe(false);
    });

    it('adds the management fee tier for a Premium plan', () => {
      const breakdown = priceMonthlySubscription(CarePlanType.Premium, 100, config);
      // 100h gross 250,000; discount 1,700 naira (170,000 kobo); fee 45,000 naira.
      expect(breakdown.discountMinor).toBe(1_700_000);
      expect(breakdown.netHoursMinor).toBe(23_300_000);
      expect(breakdown.managementFeeMinor).toBe(4_500_000);
      expect(breakdown.totalMinor).toBe(27_800_000);
      expect(breakdown.quoteRequired).toBe(false);
    });

    it('flags a Premium plan below the minimum contracted hours for a manual quote', () => {
      const breakdown = priceMonthlySubscription(CarePlanType.Premium, 10, config);
      expect(breakdown.managementFeeMinor).toBe(0);
      expect(breakdown.quoteRequired).toBe(true);
    });
  });
});
