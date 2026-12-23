import { ValidationException } from '@shared/domain/domain-exception';
import { SubscriptionOps } from './subscription-ops.entity';
import { SubscriptionOpsEventType } from './subscription-ops-event-type.enum';

const T0 = new Date('2026-03-17T09:00:00.000Z');
const T1 = new Date('2026-06-01T09:00:00.000Z');
const CYCLE_END = new Date('2026-11-15T00:00:00.000Z');

function ops(): SubscriptionOps {
  return SubscriptionOps.create({
    id: 'ops-1',
    subscriptionId: 'sub-1',
    contractStartAt: new Date('2026-03-15T00:00:00.000Z'),
    activatedAt: T0,
    now: T0,
  });
}

describe('SubscriptionOps', () => {
  it('creates with a CREATED event and the onboarding dates', () => {
    const record = ops();
    expect(record.subscriptionId).toBe('sub-1');
    expect(record.timeline).toHaveLength(1);
    expect(record.timeline[0].type).toBe(SubscriptionOpsEventType.Created);
  });

  it('sets a flexible hours cycle and computes remaining hours', () => {
    const record = ops();
    record.setFlexibleHours(400, 285, CYCLE_END, 'admin-1', T0);
    expect(record.flexAllocatedTenths).toBe(400);
    expect(record.flexConsumedTenths).toBe(285);
    expect(record.flexRemainingTenths).toBe(115);
  });

  it('adds hours, logging the delta on the timeline', () => {
    const record = ops();
    record.setFlexibleHours(400, 285, CYCLE_END, 'admin-1', T0);
    record.addHours(100, 'admin-1', T1);
    expect(record.flexAllocatedTenths).toBe(500);
    const added = record.timeline.find((e) => e.type === SubscriptionOpsEventType.HoursAdded);
    expect(added?.hoursDeltaTenths).toBe(100);
  });

  it('records a renewal, resetting consumed hours to zero', () => {
    const record = ops();
    record.setFlexibleHours(400, 285, CYCLE_END, 'admin-1', T0);
    record.recordRenewal('Premium plan monthly cycle successfully renewed.', 'System', T1);
    expect(record.flexConsumedTenths).toBe(0);
    expect(record.timeline.at(-1)?.type).toBe(SubscriptionOpsEventType.RenewalCompleted);
  });

  it('opens the hours cycle from a contracted allocation', () => {
    const record = ops();
    record.openCycle(400, CYCLE_END, T0);
    expect(record.flexAllocatedTenths).toBe(400);
    expect(record.flexConsumedTenths).toBe(0);
    expect(record.flexRemainingTenths).toBe(400);
    expect(record.flexCycleEndsAt).toEqual(CYCLE_END);
  });

  it('consumes delivered hours from the cycle balance', () => {
    const record = ops();
    record.setFlexibleHours(400, 285, CYCLE_END, 'admin-1', T0);
    record.consumeHours(15, T1); // 1.5h delivered
    expect(record.flexConsumedTenths).toBe(300);
    expect(record.flexRemainingTenths).toBe(100);
  });

  it('does not meter a subscription with no hours allocation', () => {
    const record = ops();
    record.consumeHours(15, T1);
    expect(record.flexConsumedTenths).toBeNull();
  });

  it('renews with the capped rollover of unused hours', () => {
    const record = ops();
    // 40h allocated, 28.5h consumed: 11.5h unused. Premium (40 percent) entitles
    // 16h, so all 11.5h unused roll into the fresh 40h cycle.
    record.setFlexibleHours(400, 285, CYCLE_END, 'admin-1', T0);
    record.renewCycle(400, 4_000, 'Renewed', 'System', T1);
    expect(record.flexAllocatedTenths).toBe(515);
    expect(record.flexConsumedTenths).toBe(0);
    expect(record.flexRolledTenths).toBe(115);
  });

  it('caps the rollover at the plan entitlement', () => {
    const record = ops();
    // 35h unused but Premium entitles only 16h, so 16h roll.
    record.setFlexibleHours(400, 50, CYCLE_END, 'admin-1', T0);
    record.renewCycle(400, 4_000, 'Renewed', 'System', T1);
    expect(record.flexAllocatedTenths).toBe(560);
    expect(record.flexRolledTenths).toBe(160);
  });

  it('does not roll previously rolled hours a second time', () => {
    const record = ops();
    record.setFlexibleHours(100, 0, CYCLE_END, 'admin-1', T0);
    record.renewCycle(100, 10_000, 'Renewed', 'System', T1); // rolls the full 100
    expect(record.flexRolledTenths).toBe(100);
    // Nothing consumed: the 100 rolled survive but may not roll again; only the
    // fresh 100 unused are eligible, so the rollover is 100, not 200.
    record.renewCycle(1_000, 10_000, 'Renewed again', 'System', T1);
    expect(record.flexRolledTenths).toBe(100);
    expect(record.flexAllocatedTenths).toBe(1_100);
  });

  it('assigns a coordinator and appends notes, rejecting an empty note', () => {
    const record = ops();
    record.assignCoordinator('coord-1', 'admin-1', T0);
    expect(record.coordinatorId).toBe('coord-1');
    record.addNote('  Family prefers morning visits  ', 'admin-1', 'Sarah Jenkins', T1);
    expect(record.noteLog).toHaveLength(1);
    expect(record.noteLog[0].body).toBe('Family prefers morning visits');
    expect(() => record.addNote('   ', 'admin-1', null, T1)).toThrow(ValidationException);
  });

  it('pulls pending events and notes once for persistence', () => {
    const record = ops();
    record.addNote('note', 'admin-1', null, T0);
    expect(record.pullPendingEvents().length).toBeGreaterThanOrEqual(1);
    expect(record.pullPendingNotes()).toHaveLength(1);
    expect(record.pullPendingEvents()).toHaveLength(0);
    expect(record.pullPendingNotes()).toHaveLength(0);
  });
});
