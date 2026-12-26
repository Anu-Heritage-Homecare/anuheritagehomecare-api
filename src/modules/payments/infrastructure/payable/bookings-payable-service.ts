import { Inject, Injectable } from '@nestjs/common';
import { CLOCK, Clock } from '@shared/application/ports/clock.port';
import { BOOKING_REPOSITORY, BookingRepository } from '@modules/bookings/domain/booking.repository';
import { BookingStatus } from '@modules/bookings/domain/booking-status.enum';
import {
  SUBSCRIPTION_REPOSITORY,
  SubscriptionRepository,
} from '@modules/bookings/domain/subscription.repository';
import { SubscriptionStatus } from '@modules/bookings/domain/subscription-status.enum';
import {
  CARE_PLAN_REPOSITORY,
  CarePlanRepository,
} from '@modules/care-plans/domain/care-plan.repository';
import {
  VISIT_SCHEDULER,
  VisitScheduler,
} from '@modules/visits/application/ports/visit-scheduler.port';
import { PayableType } from '../../domain/payable-type.enum';
import { PayableService, PayableSummary } from '../../application/ports/payable-service.port';
import {
  SUBSCRIPTION_HOURS_INITIALIZER,
  SubscriptionHoursInitializer,
} from '../../application/ports/subscription-hours-initializer.port';

/**
 * Adapter that satisfies the payments PayableService port by delegating to the
 * bookings and subscriptions repositories. Reads the amount and currency to
 * charge, and, on success, confirms the booking or activates the subscription.
 */
@Injectable()
export class BookingsPayableService implements PayableService {
  constructor(
    @Inject(BOOKING_REPOSITORY) private readonly bookings: BookingRepository,
    @Inject(SUBSCRIPTION_REPOSITORY) private readonly subscriptions: SubscriptionRepository,
    @Inject(CARE_PLAN_REPOSITORY) private readonly plans: CarePlanRepository,
    @Inject(VISIT_SCHEDULER) private readonly visitScheduler: VisitScheduler,
    @Inject(SUBSCRIPTION_HOURS_INITIALIZER)
    private readonly hoursInitializer: SubscriptionHoursInitializer,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  async load(payableType: PayableType, payableId: string): Promise<PayableSummary | null> {
    if (payableType === PayableType.Booking) {
      const booking = await this.bookings.findById(payableId);
      if (booking === null) {
        return null;
      }
      return {
        ownerId: booking.ownerId,
        currency: booking.price.total.currency,
        amountMinor: booking.price.total.amountMinor,
        alreadyPaid: booking.status !== BookingStatus.PendingPayment,
        recurring: null,
      };
    }

    if (payableType !== PayableType.Subscription) {
      // Other payables (for example invoices) are resolved by their own context
      // and passed in pre-resolved, so there is nothing to load here.
      return null;
    }

    const subscription = await this.subscriptions.findById(payableId);
    if (subscription === null) {
      return null;
    }
    const plan = await this.plans.findByType(subscription.planType);
    const price = plan?.priceFor(subscription.monthlyPrice.currency) ?? null;
    return {
      ownerId: subscription.ownerId,
      currency: subscription.monthlyPrice.currency,
      amountMinor: subscription.monthlyPrice.amountMinor,
      alreadyPaid: subscription.status !== SubscriptionStatus.PendingPayment,
      recurring: {
        stripePriceId: price?.stripePriceId ?? null,
        paystackPlanCode: price?.paystackPlanCode ?? null,
      },
    };
  }

  async markPaid(payableType: PayableType, payableId: string): Promise<void> {
    if (payableType === PayableType.Booking) {
      const booking = await this.bookings.findById(payableId);
      if (booking === null) {
        return;
      }
      // Generate the visit only on the first confirmation, so a webhook retry
      // (status already Confirmed) does not create duplicate visits.
      // shortcut: idempotency is keyed on the status edge, not a source id on the
      // visit; a save that succeeds then a generation that fails would leave the
      // booking paid with no visit. Add a sourceBookingId to Visit to make this
      // exactly once and traceable.
      const firstConfirmation = booking.status === BookingStatus.PendingPayment;
      booking.confirm(this.clock.now());
      await this.bookings.save(booking);
      if (firstConfirmation) {
        await this.visitScheduler.scheduleOneOff({
          careRecipientId: booking.careRecipientId,
          date: booking.serviceDate,
          startMinute: booking.startTime.minutes,
          endMinute: booking.endMinute,
        });
      }
      return;
    }

    if (payableType !== PayableType.Subscription) {
      // Invoices reflect payment on read from the settling charge, so there is
      // nothing to mark here.
      return;
    }

    const subscription = await this.subscriptions.findById(payableId);
    if (subscription === null) {
      return;
    }
    const firstActivation = subscription.status === SubscriptionStatus.PendingPayment;
    const now = this.clock.now();
    subscription.activate(now);
    await this.subscriptions.save(subscription);
    if (firstActivation) {
      await this.hoursInitializer.openCycle(
        subscription.id,
        subscription.contractedHours,
        subscription.startDate,
        now,
      );
      await this.visitScheduler.scheduleForSubscription({
        careRecipientId: subscription.careRecipientId,
        subscriptionId: subscription.id,
        startDate: subscription.startDate,
      });
    }
  }
}
