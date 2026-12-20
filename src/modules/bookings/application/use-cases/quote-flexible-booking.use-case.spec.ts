import { Currency } from '@shared/domain/currency.enum';
import { NotFoundDomainException, ValidationException } from '@shared/domain/domain-exception';
import { CarePlanType } from '@modules/care-plans/domain/care-plan-type.enum';
import { FlexibleRateOption } from '@modules/care-plans/domain/pricing/pricing-policy';
import { FakeCarePlanRepository } from '../../test-support/doubles';
import { QuoteFlexibleBookingUseCase } from './quote-flexible-booking.use-case';

describe('QuoteFlexibleBookingUseCase', () => {
  let useCase: QuoteFlexibleBookingUseCase;

  beforeEach(() => {
    useCase = new QuoteFlexibleBookingUseCase(new FakeCarePlanRepository());
  });

  it('prices the breakdown server side without persisting (catalog market)', async () => {
    const result = await useCase.execute({
      currency: Currency.UnitedStatesDollar,
      planType: CarePlanType.Flexible,
      rateOption: FlexibleRateOption.StandardHourly,
      hours: 6,
    });

    expect(result).toEqual({
      hours: 6,
      currency: Currency.UnitedStatesDollar,
      rateOption: FlexibleRateOption.StandardHourly,
      hourlyRateMinor: 3000,
      subtotalMinor: 18000,
      serviceFeeMinor: 1000,
      totalMinor: 19000,
      quoteRequired: false,
    });
  });

  it('rejects an hours choice the plan does not offer', async () => {
    await expect(
      useCase.execute({
        currency: Currency.UnitedStatesDollar,
        planType: CarePlanType.Flexible,
        rateOption: FlexibleRateOption.StandardHourly,
        hours: 5,
      }),
    ).rejects.toBeInstanceOf(ValidationException);
  });

  it('rejects a monthly plan selection (that is the subscription flow)', async () => {
    await expect(
      useCase.execute({
        currency: Currency.UnitedStatesDollar,
        planType: CarePlanType.StandardMonthly,
        rateOption: FlexibleRateOption.StandardHourly,
        hours: 6,
      }),
    ).rejects.toBeInstanceOf(ValidationException);
  });

  it('is not found for a plan the catalog does not carry', async () => {
    await expect(
      useCase.execute({
        currency: Currency.UnitedStatesDollar,
        planType: CarePlanType.LiveIn,
        rateOption: FlexibleRateOption.StandardHourly,
        hours: 6,
      }),
    ).rejects.toBeInstanceOf(NotFoundDomainException);
  });

  it('prices standard hourly in Nigeria through the engine (no service fee)', async () => {
    const result = await useCase.execute({
      currency: Currency.NigerianNaira,
      planType: CarePlanType.Flexible,
      rateOption: FlexibleRateOption.StandardHourly,
      hours: 6,
    });

    expect(result.currency).toBe(Currency.NigerianNaira);
    expect(result.hourlyRateMinor).toBe(250_000);
    expect(result.subtotalMinor).toBe(1_500_000);
    expect(result.totalMinor).toBe(1_500_000);
    expect(result.quoteRequired).toBe(false);
  });

  it('prices a sleep in session at its fixed figure and length, ignoring hours', async () => {
    const result = await useCase.execute({
      currency: Currency.NigerianNaira,
      planType: CarePlanType.Flexible,
      rateOption: FlexibleRateOption.SleepIn,
      hours: 6,
    });

    expect(result.hours).toBe(12);
    expect(result.subtotalMinor).toBe(1_500_000);
    expect(result.quoteRequired).toBe(false);
  });

  it('flags the 24h continuous option as quote required', async () => {
    const result = await useCase.execute({
      currency: Currency.NigerianNaira,
      planType: CarePlanType.Flexible,
      rateOption: FlexibleRateOption.Continuous24h,
      hours: 24,
    });

    expect(result.hours).toBe(24);
    expect(result.subtotalMinor).toBe(6_000_000);
    expect(result.quoteRequired).toBe(true);
  });

  it('rejects a session rate option in a market with no configured figures', async () => {
    await expect(
      useCase.execute({
        currency: Currency.UnitedStatesDollar,
        planType: CarePlanType.Flexible,
        rateOption: FlexibleRateOption.SleepIn,
        hours: 12,
      }),
    ).rejects.toBeInstanceOf(ValidationException);
  });
});
