import {
  PAUSE_MAX_DAYS,
  PAUSE_MIN_DAYS,
  PlanChangeKind,
  canPauseAgain,
  classifyPlanChange,
  isValidPauseDuration,
  pauseMinIntervalMonths,
  prorationChargeMinor,
} from './plan-change-policy';
import { CarePlanType } from '../care-plan-type.enum';

const utc = (iso: string): Date => new Date(`${iso}T00:00:00.000Z`);

describe('plan change policy (FR-01.06)', () => {
  describe('classification', () => {
    it('classifies by the monthly price', () => {
      expect(classifyPlanChange(100, 150)).toBe(PlanChangeKind.Upgrade);
      expect(classifyPlanChange(150, 100)).toBe(PlanChangeKind.Downgrade);
      expect(classifyPlanChange(100, 100)).toBe(PlanChangeKind.Unchanged);
    });
  });

  describe('upgrade proration', () => {
    const cycle = { cycleStart: utc('2026-02-01'), cycleEnd: utc('2026-03-01') }; // 28 day cycle

    it('charges the full difference when the upgrade is on the cycle start', () => {
      expect(
        prorationChargeMinor({
          oldMonthlyMinor: 100_000,
          newMonthlyMinor: 128_000,
          ...cycle,
          changeDate: utc('2026-02-01'),
        }),
      ).toBe(28_000);
    });

    it('prorates the difference for the days remaining in the cycle', () => {
      // 14 of 28 days remain, difference 28,000 -> 14,000.
      expect(
        prorationChargeMinor({
          oldMonthlyMinor: 100_000,
          newMonthlyMinor: 128_000,
          ...cycle,
          changeDate: utc('2026-02-15'),
        }),
      ).toBe(14_000);
    });

    it('charges nothing for a downgrade or an unchanged price (takes effect next renewal)', () => {
      expect(
        prorationChargeMinor({
          oldMonthlyMinor: 128_000,
          newMonthlyMinor: 100_000,
          ...cycle,
          changeDate: utc('2026-02-15'),
        }),
      ).toBe(0);
      expect(
        prorationChargeMinor({
          oldMonthlyMinor: 100_000,
          newMonthlyMinor: 100_000,
          ...cycle,
          changeDate: utc('2026-02-15'),
        }),
      ).toBe(0);
    });
  });

  describe('pause windows', () => {
    it('allows 7 to 30 consecutive days only', () => {
      expect(isValidPauseDuration(PAUSE_MIN_DAYS)).toBe(true);
      expect(isValidPauseDuration(PAUSE_MAX_DAYS)).toBe(true);
      expect(isValidPauseDuration(6)).toBe(false);
      expect(isValidPauseDuration(31)).toBe(false);
      expect(isValidPauseDuration(10.5)).toBe(false);
    });

    it('sets the pause interval by plan', () => {
      expect(pauseMinIntervalMonths(CarePlanType.StandardMonthly)).toBe(6);
      expect(pauseMinIntervalMonths(CarePlanType.Premium)).toBe(3);
      expect(pauseMinIntervalMonths(CarePlanType.LiveIn)).toBeNull();
    });

    it('enforces the Standard six month interval between pauses', () => {
      const last = utc('2026-01-15');
      expect(canPauseAgain(CarePlanType.StandardMonthly, last, utc('2026-06-15'))).toBe(false);
      expect(canPauseAgain(CarePlanType.StandardMonthly, last, utc('2026-07-15'))).toBe(true);
    });

    it('enforces the Premium three month interval between pauses', () => {
      const last = utc('2026-01-15');
      expect(canPauseAgain(CarePlanType.Premium, last, utc('2026-03-15'))).toBe(false);
      expect(canPauseAgain(CarePlanType.Premium, last, utc('2026-04-15'))).toBe(true);
    });

    it('allows a first pause and a plan with no fixed interval', () => {
      expect(canPauseAgain(CarePlanType.StandardMonthly, null, utc('2026-01-01'))).toBe(true);
      expect(canPauseAgain(CarePlanType.LiveIn, utc('2026-01-01'), utc('2026-01-02'))).toBe(true);
    });
  });
});
