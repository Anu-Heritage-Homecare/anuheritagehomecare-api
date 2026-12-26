import { ANU_ASSESSMENT } from './anu-pricing.config';
import { assessmentCreditMinor, requiresAssessment } from './assessment-policy';
import { CarePlanType } from '../care-plan-type.enum';

const utc = (iso: string): Date => new Date(`${iso}T00:00:00.000Z`);
const config = ANU_ASSESSMENT;

describe('assessment policy (FR-01.04)', () => {
  describe('requiresAssessment', () => {
    it('requires an assessment for the subscription plans, not Flexible', () => {
      expect(requiresAssessment(CarePlanType.StandardMonthly)).toBe(true);
      expect(requiresAssessment(CarePlanType.Premium)).toBe(true);
      expect(requiresAssessment(CarePlanType.LiveIn)).toBe(true);
      expect(requiresAssessment(CarePlanType.Flexible)).toBe(false);
    });
  });

  describe('assessment credit', () => {
    const base = {
      assessmentPaidAt: utc('2026-01-01'),
      planType: CarePlanType.StandardMonthly,
      alreadyCredited: false,
      config,
    };

    it('credits the full fee to a first eligible subscription inside the window', () => {
      expect(assessmentCreditMinor({ ...base, subscriptionStartAt: utc('2026-01-20') })).toBe(
        1_500_000,
      );
    });

    it('credits on the last day of the 30 day window', () => {
      expect(assessmentCreditMinor({ ...base, subscriptionStartAt: utc('2026-01-31') })).toBe(
        1_500_000,
      );
    });

    it('does not credit past the window', () => {
      expect(assessmentCreditMinor({ ...base, subscriptionStartAt: utc('2026-02-01') })).toBe(0);
    });

    it('does not credit a start before the assessment', () => {
      expect(assessmentCreditMinor({ ...base, subscriptionStartAt: utc('2025-12-20') })).toBe(0);
    });

    it('does not credit the Flexible plan', () => {
      expect(
        assessmentCreditMinor({
          ...base,
          planType: CarePlanType.Flexible,
          subscriptionStartAt: utc('2026-01-20'),
        }),
      ).toBe(0);
    });

    it('credits only once (first eligible subscription)', () => {
      expect(
        assessmentCreditMinor({
          ...base,
          alreadyCredited: true,
          subscriptionStartAt: utc('2026-01-20'),
        }),
      ).toBe(0);
    });
  });
});
