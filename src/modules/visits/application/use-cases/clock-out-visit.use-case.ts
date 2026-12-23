import { Inject, Injectable, Logger } from '@nestjs/common';
import { CLOCK, Clock } from '@shared/application/ports/clock.port';
import { VISIT_REPOSITORY, VisitRepository } from '../../domain/visit.repository';
import { VisitCompletionResult, toVisitCompletion } from '../dto/visit-completion.result';
import { loadOwnedVisit } from '../load-owned-visit';
import {
  CARE_RECIPIENT_DIRECTORY,
  CareRecipientDirectory,
} from '../ports/care-recipient-directory.port';
import {
  SUBSCRIPTION_HOURS_LEDGER,
  SubscriptionHoursLedger,
} from '../ports/subscription-hours-ledger.port';

/** Seconds of delivered care per one tenth of an hour (3600 / 10). */
const SECONDS_PER_TENTH = 360;

export interface ClockOutVisitCommand {
  caregiverId: string;
  visitId: string;
}

/**
 * Use case: a caregiver clocks out of a visit that is under way, completing it.
 * This is the submit at the end of the review flow. A visit that does not exist
 * or belongs to another caregiver is reported as not found. The server stamps the
 * clock out time, which is the source of truth for how long the visit took, and
 * the response carries the recipient and the time breakdown for the confirmation
 * screen.
 */
@Injectable()
export class ClockOutVisitUseCase {
  private readonly logger = new Logger(ClockOutVisitUseCase.name);

  constructor(
    @Inject(VISIT_REPOSITORY) private readonly visits: VisitRepository,
    @Inject(CARE_RECIPIENT_DIRECTORY) private readonly recipients: CareRecipientDirectory,
    @Inject(SUBSCRIPTION_HOURS_LEDGER) private readonly ledger: SubscriptionHoursLedger,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  async execute(command: ClockOutVisitCommand): Promise<VisitCompletionResult> {
    const now = this.clock.now();
    const visit = await loadOwnedVisit(this.visits, command.visitId, command.caregiverId);

    visit.clockOut(now);
    await this.visits.save(visit);

    await this.meterHours(visit.subscriptionId, visit.activeSeconds, now);

    const snapshots = await this.recipients.lookup([visit.careRecipientId]);
    const recipient = snapshots.get(visit.careRecipientId);
    return toVisitCompletion(visit, recipient?.name ?? null);
  }

  /**
   * Draw the delivered time down from the subscription's hours ledger. Best effort
   * after the visit is saved: the completed visit is the source of truth, so a
   * ledger failure is logged for admin reconciliation rather than failing clock out.
   * shortcut: not atomic with the visit save; a missed debit is corrected by an
   * admin hours adjustment. Upgrade to an outbox when visits publish domain events.
   */
  private async meterHours(
    subscriptionId: string | null,
    activeSeconds: number | null,
    now: Date,
  ): Promise<void> {
    if (subscriptionId === null || activeSeconds === null) {
      return;
    }
    const deltaTenths = Math.round(activeSeconds / SECONDS_PER_TENTH);
    if (deltaTenths <= 0) {
      return;
    }
    try {
      await this.ledger.consume(subscriptionId, deltaTenths, now);
    } catch (error) {
      this.logger.warn(
        `Failed to meter ${deltaTenths} tenths against subscription ${subscriptionId}: ${String(error)}`,
      );
    }
  }
}
