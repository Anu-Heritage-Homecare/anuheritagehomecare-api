import { Currency } from '@shared/domain/currency.enum';
import { ValidationException } from '@shared/domain/domain-exception';
import { CarePlanType } from '@modules/care-plans/domain/care-plan-type.enum';
import { FakeCarePlanRepository } from '../../test-support/doubles';
import { QuoteSubscriptionUseCase } from './quote-subscription.use-case';

describe('QuoteSubscriptionUseCase', () => {
  let useCase: QuoteSubscriptionUseCase;

  beforeEach(() => {
    useCase = new QuoteSubscriptionUseCase(new FakeCarePlanRepository());
  });

  it('prices a Standard plan by contracted hours with the marginal discount', async () => {
    const result = await useCase.execute({
      currency: Currency.NigerianNaira,
      planType: CarePlanType.StandardMonthly,
      contractedHours: 50,
    });

    expect(result.grossHoursMinor).toBe(12_500_000);
    expect(result.discountMinor).toBe(600_000);
    expect(result.netHoursMinor).toBe(11_900_000);
    expect(result.managementFeeMinor).toBe(0);
    expect(result.totalMinor).toBe(11_900_000);
    expect(result.quoteRequired).toBe(false);
  });

  it('adds the management fee tier for a Premium plan', async () => {
    const result = await useCase.execute({
      currency: Currency.NigerianNaira,
      planType: CarePlanType.Premium,
      contractedHours: 100,
    });

    expect(result.managementFeeMinor).toBe(4_500_000);
    expect(result.totalMinor).toBe(27_800_000);
  });

  it('rejects the Flexible plan (that is the booking quote)', async () => {
    await expect(
      useCase.execute({
        currency: Currency.NigerianNaira,
        planType: CarePlanType.Flexible,
        contractedHours: 50,
      }),
    ).rejects.toBeInstanceOf(ValidationException);
  });

  it('declines a currency with no configured pricing', async () => {
    await expect(
      useCase.execute({
        currency: Currency.UnitedStatesDollar,
        planType: CarePlanType.StandardMonthly,
        contractedHours: 50,
      }),
    ).rejects.toBeInstanceOf(ValidationException);
  });

  it('rejects non positive contracted hours', async () => {
    await expect(
      useCase.execute({
        currency: Currency.NigerianNaira,
        planType: CarePlanType.StandardMonthly,
        contractedHours: 0,
      }),
    ).rejects.toBeInstanceOf(ValidationException);
  });
});
