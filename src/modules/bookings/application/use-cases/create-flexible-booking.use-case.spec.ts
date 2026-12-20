import { Currency } from '@shared/domain/currency.enum';
import { NotFoundDomainException, ValidationException } from '@shared/domain/domain-exception';
import { CarePlanType } from '@modules/care-plans/domain/care-plan-type.enum';
import { FlexibleRateOption } from '@modules/care-plans/domain/pricing/pricing-policy';
import { BookingStatus } from '../../domain/booking-status.enum';
import {
  FakeCarePlanRepository,
  FakeCareRecipientAccess,
  InMemoryBookingRepository,
  fakeBookingConfig,
  fixedClock,
  sequentialIds,
} from '../../test-support/doubles';
import { CreateFlexibleBookingCommand } from '../commands/create-flexible-booking.command';
import { CreateFlexibleBookingUseCase } from './create-flexible-booking.use-case';

describe('CreateFlexibleBookingUseCase', () => {
  let bookings: InMemoryBookingRepository;
  let useCase: CreateFlexibleBookingUseCase;

  const command: CreateFlexibleBookingCommand = {
    ownerId: 'owner-1',
    currency: Currency.UnitedStatesDollar,
    planType: CarePlanType.Flexible,
    rateOption: FlexibleRateOption.StandardHourly,
    careRecipientId: 'recipient-1',
    hours: 6,
    serviceDate: '2026-07-28',
    startTime: '09:00',
  };

  const ngnCommand: CreateFlexibleBookingCommand = {
    ...command,
    currency: Currency.NigerianNaira,
  };

  beforeEach(() => {
    bookings = new InMemoryBookingRepository();
    useCase = new CreateFlexibleBookingUseCase(
      bookings,
      new FakeCarePlanRepository(),
      new FakeCareRecipientAccess(),
      fixedClock,
      sequentialIds('booking'),
      fakeBookingConfig(),
    );
  });

  it('prices the booking server side and stores it awaiting payment', async () => {
    const result = await useCase.execute(command);

    expect(result.status).toBe(BookingStatus.PendingPayment);
    expect(result.price.hourlyRateMinor).toBe(3000);
    expect(result.price.subtotalMinor).toBe(18000);
    expect(result.price.serviceFeeMinor).toBe(1000);
    expect(result.price.totalMinor).toBe(19000);
    expect(result.endTime).toBe('15:00');
    expect(result.planType).toBe(CarePlanType.Flexible);
    expect(bookings.store.size).toBe(1);
  });

  it('prices standard hourly in Nigeria through the engine (hourly rate, no service fee)', async () => {
    const result = await useCase.execute(ngnCommand);

    expect(result.price.hourlyRateMinor).toBe(250_000);
    expect(result.price.subtotalMinor).toBe(1_500_000);
    expect(result.price.serviceFeeMinor).toBe(0);
    expect(result.price.totalMinor).toBe(1_500_000);
    expect(result.endTime).toBe('15:00');
  });

  it('prices a sleep in session at its fixed figure and server set length', async () => {
    const result = await useCase.execute({
      ...ngnCommand,
      rateOption: FlexibleRateOption.SleepIn,
      hours: 6,
    });

    expect(result.price.subtotalMinor).toBe(1_500_000);
    expect(result.price.totalMinor).toBe(1_500_000);
    // The 6 hour request is ignored; the session is the fixed 12 hour length.
    expect(result.endTime).toBe('21:00');
  });

  it('refuses to self book the 24h continuous option (office quote required)', async () => {
    await expect(
      useCase.execute({ ...ngnCommand, rateOption: FlexibleRateOption.Continuous24h }),
    ).rejects.toBeInstanceOf(ValidationException);
    expect(bookings.store.size).toBe(0);
  });

  it('rejects a session rate option in a market with no configured figures', async () => {
    await expect(
      useCase.execute({ ...command, rateOption: FlexibleRateOption.SleepIn }),
    ).rejects.toBeInstanceOf(ValidationException);
  });

  it('rejects a monthly plan selection (that is the subscription flow)', async () => {
    await expect(
      useCase.execute({ ...command, planType: CarePlanType.StandardMonthly }),
    ).rejects.toBeInstanceOf(ValidationException);
    expect(bookings.store.size).toBe(0);
  });

  it('rejects an hours choice the plan does not offer', async () => {
    await expect(useCase.execute({ ...command, hours: 5 })).rejects.toBeInstanceOf(
      ValidationException,
    );
  });

  it('rejects a date and time in the past', async () => {
    await expect(useCase.execute({ ...command, serviceDate: '2020-01-01' })).rejects.toBeInstanceOf(
      ValidationException,
    );
  });

  it('rejects booking for a care recipient the owner cannot access', async () => {
    await expect(
      useCase.execute({ ...command, careRecipientId: 'someone-else' }),
    ).rejects.toBeInstanceOf(NotFoundDomainException);
  });
});
