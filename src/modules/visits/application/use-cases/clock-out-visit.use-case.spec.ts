import { NotFoundDomainException, ValidationException } from '@shared/domain/domain-exception';
import { VisitStatus } from '../../domain/visit-status.enum';
import { VisitBreak } from '../../domain/value-objects/visit-break.vo';
import {
  FIXED_NOW,
  FakeCareRecipientDirectory,
  InMemoryVisitRepository,
  buildSnapshot,
  buildVisit,
  fixedClock,
} from '../../test-support/doubles';
import { SubscriptionHoursLedger } from '../ports/subscription-hours-ledger.port';
import { ClockOutVisitUseCase } from './clock-out-visit.use-case';

class FakeHoursLedger implements SubscriptionHoursLedger {
  public readonly calls: { subscriptionId: string; deltaTenths: number }[] = [];
  consume(subscriptionId: string, deltaTenths: number): Promise<void> {
    this.calls.push({ subscriptionId, deltaTenths });
    return Promise.resolve();
  }
}

describe('ClockOutVisitUseCase', () => {
  let visits: InMemoryVisitRepository;
  let recipients: FakeCareRecipientDirectory;
  let ledger: FakeHoursLedger;
  let useCase: ClockOutVisitUseCase;

  beforeEach(() => {
    visits = new InMemoryVisitRepository();
    recipients = new FakeCareRecipientDirectory();
    recipients.add(buildSnapshot());
    ledger = new FakeHoursLedger();
    useCase = new ClockOutVisitUseCase(visits, recipients, ledger, fixedClock);
  });

  it('completes a visit and returns the recipient and time breakdown', async () => {
    // Clocked in fifteen minutes and thirty two seconds before now, with a two
    // minute break, so the active time excludes the break.
    const clockInAt = new Date(FIXED_NOW.getTime() - (15 * 60 + 32) * 1000);
    const breakStart = new Date(clockInAt.getTime() + 60 * 1000);
    await visits.save(
      buildVisit({
        id: 'v1',
        status: VisitStatus.InProgress,
        clockInAt,
        breaks: [VisitBreak.rehydrate(breakStart, new Date(breakStart.getTime() + 120 * 1000))],
      }),
    );

    const result = await useCase.execute({ caregiverId: 'caregiver-1', visitId: 'v1' });

    expect(result.status).toBe(VisitStatus.Completed);
    expect(result.recipientName).toBe('Eleanor Ross');
    expect(result.clockOutAt).not.toBeNull();
    expect(result.breakSeconds).toBe(120);
    // 932 seconds elapsed, less the 120 second break.
    expect(result.activeSeconds).toBe(812);
    // No subscription link, so nothing is metered.
    expect(ledger.calls).toHaveLength(0);
  });

  it('meters the delivered active hours against a linked subscription', async () => {
    const clockInAt = new Date(FIXED_NOW.getTime() - 3600 * 1000); // one hour
    await visits.save(
      buildVisit({
        id: 'v1',
        subscriptionId: 'sub-1',
        status: VisitStatus.InProgress,
        clockInAt,
      }),
    );

    await useCase.execute({ caregiverId: 'caregiver-1', visitId: 'v1' });

    // One hour of active care draws 10 tenths from the subscription's ledger.
    expect(ledger.calls).toEqual([{ subscriptionId: 'sub-1', deltaTenths: 10 }]);
  });

  it('refuses to clock out a visit that was never clocked into', async () => {
    await visits.save(buildVisit({ id: 'v1', status: VisitStatus.Scheduled }));

    await expect(
      useCase.execute({ caregiverId: 'caregiver-1', visitId: 'v1' }),
    ).rejects.toBeInstanceOf(ValidationException);
  });

  it('hides a visit that belongs to another caregiver', async () => {
    await visits.save(buildVisit({ id: 'v1', caregiverId: 'caregiver-2' }));

    await expect(
      useCase.execute({ caregiverId: 'caregiver-1', visitId: 'v1' }),
    ).rejects.toBeInstanceOf(NotFoundDomainException);
  });
});
