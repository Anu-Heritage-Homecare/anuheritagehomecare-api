import { CarePlanType } from './care-plan-type.enum';
import { inclusionsForPlan } from './plan-inclusions';

describe('plan inclusions (FR-01.01)', () => {
  it('includes the core items in every package', () => {
    const core = [
      'Core app access',
      'Safety monitoring',
      'Daily care reports',
      'Appropriately qualified caregivers',
    ];
    for (const type of Object.values(CarePlanType)) {
      expect(inclusionsForPlan(type)).toEqual(expect.arrayContaining(core));
    }
  });

  it('adds the enhanced care only to Premium', () => {
    const premium = inclusionsForPlan(CarePlanType.Premium);
    expect(premium).toContain('Dedicated care coordinator');
    expect(premium.length).toBeGreaterThan(inclusionsForPlan(CarePlanType.StandardMonthly).length);
    expect(inclusionsForPlan(CarePlanType.StandardMonthly)).not.toContain(
      'Dedicated care coordinator',
    );
  });

  it('covers the new Customized package', () => {
    expect(inclusionsForPlan(CarePlanType.Customized).length).toBeGreaterThan(0);
  });

  it('returns a fresh array that cannot mutate the source', () => {
    const first = inclusionsForPlan(CarePlanType.Flexible);
    first.push('tampered');
    expect(inclusionsForPlan(CarePlanType.Flexible)).not.toContain('tampered');
  });
});
