import { IdGenerator } from '@shared/application/ports/id-generator.port';
import { SubscriptionOps } from '@modules/subscription-management/domain/subscription-ops.entity';
import { SubscriptionOpsRepository } from '@modules/subscription-management/domain/subscription-ops.repository';
import { SubscriptionOpsHoursInitializer } from './subscription-ops-hours-initializer';

const NOW = new Date('2026-03-10T00:00:00.000Z');
const START = new Date('2026-01-31T00:00:00.000Z');

const ids: IdGenerator = { generate: () => 'ops-new' };

function repo(existing: SubscriptionOps | null): SubscriptionOpsRepository & {
  saved: SubscriptionOps[];
} {
  const saved: SubscriptionOps[] = [];
  return {
    saved,
    findBySubscriptionId: () => Promise.resolve(existing),
    save: (o) => {
      saved.push(o);
      return Promise.resolve();
    },
  };
}

describe('SubscriptionOpsHoursInitializer', () => {
  it('opens a fresh cycle from the contracted hours, anchored to the period', () => {
    const store = repo(null);
    return new SubscriptionOpsHoursInitializer(store, ids)
      .openCycle('sub-1', 40, START, NOW)
      .then(() => {
        const overlay = store.saved[0];
        expect(overlay.flexAllocatedTenths).toBe(400);
        expect(overlay.flexConsumedTenths).toBe(0);
        // 31st anchor clamps to Feb 28, so the Feb cycle ends the day before Mar 31.
        expect(overlay.flexCycleEndsAt?.toISOString().slice(0, 10)).toBe('2026-03-30');
      });
  });

  it('skips a plan with no contracted hours', async () => {
    const store = repo(null);
    await new SubscriptionOpsHoursInitializer(store, ids).openCycle('sub-1', null, START, NOW);
    expect(store.saved).toHaveLength(0);
  });

  it('does not reseed a subscription whose cycle is already open', async () => {
    const existing = SubscriptionOps.create({ id: 'ops-1', subscriptionId: 'sub-1', now: NOW });
    existing.openCycle(400, START, NOW);
    const store = repo(existing);
    await new SubscriptionOpsHoursInitializer(store, ids).openCycle('sub-1', 80, START, NOW);
    expect(store.saved).toHaveLength(0);
  });
});
