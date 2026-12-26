import { Inject, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { BookingConfig } from '@config/configuration';
import { CLOCK, Clock } from '@shared/application/ports/clock.port';
import { ID_GENERATOR, IdGenerator } from '@shared/application/ports/id-generator.port';
import { NotFoundDomainException, ValidationException } from '@shared/domain/domain-exception';
import { Money } from '@shared/domain/money.vo';
import {
  CARE_PLAN_REPOSITORY,
  CarePlanRepository,
} from '@modules/care-plans/domain/care-plan.repository';
import { CarePlan } from '@modules/care-plans/domain/care-plan.entity';
import { pricingConfigForCurrency } from '@modules/care-plans/domain/pricing/anu-pricing.config';
import {
  FlexibleRateOption,
  priceFlexibleBooking,
} from '@modules/care-plans/domain/pricing/pricing-policy';
import { Booking } from '../../domain/booking.entity';
import { BOOKING_REPOSITORY, BookingRepository } from '../../domain/booking.repository';
import { BookingPrice } from '../../domain/value-objects/booking-price.vo';
import { TimeOfDay } from '../../domain/value-objects/time-of-day.vo';
import { CreateFlexibleBookingCommand } from '../commands/create-flexible-booking.command';
import { BookingResult, toBookingResult } from '../dto/booking.result';
import { CARE_RECIPIENT_ACCESS, CareRecipientAccess } from '../ports/care-recipient-access.port';

/**
 * Use case: create an hourly booking for a care recipient from the plan the user
 * selected. Ownership and onboarding are verified, the selected plan is confirmed
 * to be an hourly (pay as you go) plan so a monthly plan cannot be booked here, the
 * hours are checked against the plan, and the price is computed server side from
 * the catalog and snapshotted. The booking starts awaiting payment.
 */
@Injectable()
export class CreateFlexibleBookingUseCase {
  private readonly booking: BookingConfig;

  constructor(
    @Inject(BOOKING_REPOSITORY) private readonly bookings: BookingRepository,
    @Inject(CARE_PLAN_REPOSITORY) private readonly plans: CarePlanRepository,
    @Inject(CARE_RECIPIENT_ACCESS) private readonly recipients: CareRecipientAccess,
    @Inject(CLOCK) private readonly clock: Clock,
    @Inject(ID_GENERATOR) private readonly ids: IdGenerator,
    config: ConfigService,
  ) {
    this.booking = config.getOrThrow<BookingConfig>('booking');
  }

  async execute(command: CreateFlexibleBookingCommand): Promise<BookingResult> {
    await this.recipients.assertBookable(command.ownerId, command.careRecipientId);

    const plan = await this.plans.findByType(command.planType);
    if (plan === null || !plan.active) {
      throw new NotFoundDomainException('The selected plan is not available');
    }
    if (!plan.isHourly) {
      throw new ValidationException(
        'That plan is a monthly subscription; subscribe to it instead of booking hourly',
      );
    }

    const { price: bookingPrice, hours } = this.resolvePrice(plan, command);
    plan.assertHoursAllowed(hours);

    const startTime = TimeOfDay.fromString(command.startTime);
    this.assertWithinBusinessHours(startTime);
    const serviceDate = this.parseFutureDate(command.serviceDate, startTime);

    const booking = Booking.createFlexible({
      id: this.ids.generate(),
      ownerId: command.ownerId,
      careRecipientId: command.careRecipientId,
      planType: plan.type,
      hours,
      serviceDate,
      startTime,
      price: bookingPrice,
      now: this.clock.now(),
    });

    await this.bookings.save(booking);
    booking.clearDomainEvents();

    return toBookingResult(booking);
  }

  /**
   * The price to snapshot and the billed hours. A market with configured figures
   * (Nigeria) prices the chosen rate option through the engine: standard hourly
   * bills the chosen hours, the session options are fixed length all in figures,
   * and the 24h option is quote required so it cannot be self booked. A market
   * with no figures (United States) offers only standard hourly at the catalog
   * price, since the session options have no figures yet.
   */
  private resolvePrice(
    plan: CarePlan,
    command: CreateFlexibleBookingCommand,
  ): { price: BookingPrice; hours: number } {
    const config = pricingConfigForCurrency(command.currency);
    if (config !== null) {
      const breakdown = priceFlexibleBooking(command.rateOption, command.hours, config);
      if (breakdown.quoteRequired) {
        throw new ValidationException(
          'This option needs an office quote before booking; contact support',
        );
      }
      return {
        price: BookingPrice.ofSubtotal({
          hourlyRate: Money.fromMinor(config.hourlyRateMinor, command.currency),
          hours: breakdown.hours,
          subtotal: Money.fromMinor(breakdown.subtotalMinor, command.currency),
          serviceFee: Money.fromMinor(0, command.currency),
        }),
        hours: breakdown.hours,
      };
    }

    if (command.rateOption !== FlexibleRateOption.StandardHourly) {
      throw new ValidationException('That rate option is not offered in your market');
    }
    const price = plan.priceFor(command.currency);
    if (price === null) {
      throw new ValidationException('The selected plan is not offered in your currency');
    }
    return {
      price: BookingPrice.compute(price.unitAmount, price.serviceFee, command.hours),
      hours: command.hours,
    };
  }

  private assertWithinBusinessHours(startTime: TimeOfDay): void {
    if (startTime.hour < this.booking.dayStartHour || startTime.hour > this.booking.dayEndHour) {
      throw new ValidationException('The selected start time is outside bookable hours');
    }
  }

  private parseFutureDate(raw: string, startTime: TimeOfDay): Date {
    const date = new Date(`${raw}T00:00:00.000Z`);
    if (Number.isNaN(date.getTime())) {
      throw new ValidationException('Service date must be a valid calendar date');
    }
    const now = this.clock.now();
    const slotStart = Date.UTC(
      date.getUTCFullYear(),
      date.getUTCMonth(),
      date.getUTCDate(),
      startTime.hour,
    );
    if (slotStart <= now.getTime()) {
      throw new ValidationException('The selected date and time is in the past');
    }
    return date;
  }
}
