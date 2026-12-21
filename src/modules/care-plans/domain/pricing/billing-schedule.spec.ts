import { ANU_BILLING_RULES } from './anu-pricing.config';
import {
  BLOCK_EXPIRY_REMINDER_OFFSETS_DAYS,
  DUE_REMINDER_OFFSETS_DAYS,
  GRACE_DAYS,
  GraceStage,
  isLowBalance,
  addAnchoredMonths,
  anchoredMonthlyPeriod,
  flexibleBlockExpiry,
  flexibleBlockValidityDays,
  graceEscalationStage,
  graceExpiry,
  nextAnchoredMonthly,
  reminderDatesBefore,
  rolloverHours,
} from './billing-schedule';
import { CarePlanType } from '../care-plan-type.enum';

const utc = (iso: string): Date => new Date(`${iso}T00:00:00.000Z`);
const iso = (date: Date): string => date.toISOString().slice(0, 10);
const rules = ANU_BILLING_RULES;

describe('billing schedule (FR-01.05)', () => {
  describe('anniversary anchor (clamp and preserve)', () => {
    it('clamps a 31st anchor to the last day of a shorter month', () => {
      expect(iso(addAnchoredMonths(utc('2026-01-31'), 1))).toBe('2026-02-28');
    });

    it('preserves the original 31st anchor after a clamped month', () => {
      // Feb clamps to the 28th, but March returns to the 31st, not the 28th.
      expect(iso(addAnchoredMonths(utc('2026-01-31'), 2))).toBe('2026-03-31');
    });

    it('clamps to the 29th in a leap February', () => {
      expect(iso(addAnchoredMonths(utc('2028-01-31'), 1))).toBe('2028-02-29');
    });

    it('rolls a mid month anchor forward unchanged', () => {
      expect(iso(addAnchoredMonths(utc('2026-01-15'), 3))).toBe('2026-04-15');
    });

    it('finds the next anniversary strictly after the reference', () => {
      // Past the clamped Feb, the next due returns to the 31 anchor in March.
      expect(iso(nextAnchoredMonthly(utc('2026-01-31'), utc('2026-03-01')))).toBe('2026-03-31');
    });

    it('returns the clamped month when the reference falls inside it', () => {
      expect(iso(nextAnchoredMonthly(utc('2026-01-31'), utc('2026-02-10')))).toBe('2026-02-28');
    });

    it('spans the anchored period containing the reference', () => {
      const { periodStart, periodEnd } = anchoredMonthlyPeriod(
        utc('2026-01-31'),
        utc('2026-03-10'),
      );
      expect(iso(periodStart)).toBe('2026-02-28');
      expect(iso(periodEnd)).toBe('2026-03-30');
    });
  });

  describe('rollover hours', () => {
    it('rolls 20 percent of contracted Standard hours, capped by the unused balance', () => {
      expect(rolloverHours(CarePlanType.StandardMonthly, 100, 50, rules)).toBe(20);
      expect(rolloverHours(CarePlanType.StandardMonthly, 100, 10, rules)).toBe(10);
    });

    it('rolls 40 percent of contracted Premium hours', () => {
      expect(rolloverHours(CarePlanType.Premium, 100, 100, rules)).toBe(40);
    });

    it('rolls nothing for a plan with no entitlement or with nothing unused', () => {
      expect(rolloverHours(CarePlanType.LiveIn, 100, 100, rules)).toBe(0);
      expect(rolloverHours(CarePlanType.StandardMonthly, 100, 0, rules)).toBe(0);
    });
  });

  describe('Flexible block validity', () => {
    it('maps the hours band to a validity in days', () => {
      expect(flexibleBlockValidityDays(15, rules)).toBe(30);
      expect(flexibleBlockValidityDays(25, rules)).toBe(60);
      expect(flexibleBlockValidityDays(120, rules)).toBe(365);
      expect(flexibleBlockValidityDays(500, rules)).toBe(365);
    });

    it('is not a block below the smallest band', () => {
      expect(flexibleBlockValidityDays(9, rules)).toBeNull();
      expect(flexibleBlockExpiry(utc('2026-01-01'), 9, rules)).toBeNull();
    });

    it('dates the expiry of a block from its purchase date', () => {
      expect(iso(flexibleBlockExpiry(utc('2026-01-01'), 15, rules)!)).toBe('2026-01-31');
    });
  });

  describe('low balance', () => {
    it('flags a balance at or below 20 percent of the allocation', () => {
      expect(isLowBalance(20, 100)).toBe(true);
      expect(isLowBalance(10, 100)).toBe(true);
      expect(isLowBalance(21, 100)).toBe(false);
      expect(isLowBalance(0, 0)).toBe(false);
    });
  });

  describe('reminder offsets', () => {
    it('uses the FR offsets', () => {
      expect([...DUE_REMINDER_OFFSETS_DAYS]).toEqual([10, 5, 1]);
      expect([...BLOCK_EXPIRY_REMINDER_OFFSETS_DAYS]).toEqual([30, 7, 1]);
    });

    it('computes the reminder dates before a due date, earliest first', () => {
      const dates = reminderDatesBefore(utc('2026-02-10'), DUE_REMINDER_OFFSETS_DAYS).map(iso);
      expect(dates).toEqual(['2026-01-31', '2026-02-05', '2026-02-09']);
    });
  });

  describe('overdue grace escalation (FR-01.07)', () => {
    const due = utc('2026-02-10');

    it('is not overdue on or before the due date', () => {
      expect(graceEscalationStage(due, utc('2026-02-09'))).toBe(GraceStage.None);
      expect(graceEscalationStage(due, utc('2026-02-10'))).toBe(GraceStage.None);
    });

    it('walks the day 1, 2, 3 escalation ladder', () => {
      expect(graceEscalationStage(due, utc('2026-02-11'))).toBe(GraceStage.Day1ManagementAlert);
      expect(graceEscalationStage(due, utc('2026-02-12'))).toBe(
        GraceStage.Day2CoordinatorEscalation,
      );
      expect(graceEscalationStage(due, utc('2026-02-13'))).toBe(GraceStage.Day3Review);
    });

    it('expires past the three day grace window', () => {
      expect(graceEscalationStage(due, utc('2026-02-14'))).toBe(GraceStage.Expired);
      expect(GRACE_DAYS).toBe(3);
      expect(iso(graceExpiry(due))).toBe('2026-02-13');
    });
  });
});
