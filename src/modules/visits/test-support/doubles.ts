import { ConfigService } from '@nestjs/config';
import { Clock } from '@shared/application/ports/clock.port';
import {
  CareRecipientDirectory,
  RecipientSnapshot,
} from '../application/ports/care-recipient-directory.port';
import {
  OwnerContact,
  OwnerContactDirectory,
} from '../application/ports/owner-contact-directory.port';
import { SosAlert } from '../domain/sos-alert.entity';
import { SosAlertStatus } from '../domain/sos-alert-status.enum';
import { SosAlertRepository } from '../domain/sos-alert.repository';
import { VisitPriority } from '../domain/visit-priority.enum';
import { VisitStatus } from '../domain/visit-status.enum';
import { VisitType } from '../domain/visit-type.enum';
import { Visit } from '../domain/visit.entity';
import { VisitRepository } from '../domain/visit.repository';
import { MedicationAdministration } from '../domain/value-objects/medication-administration.vo';
import { VisitBreak } from '../domain/value-objects/visit-break.vo';
import { VisitNote } from '../domain/value-objects/visit-note.vo';
import { VisitObservation } from '../domain/value-objects/visit-observation.vo';
import { VisitTask } from '../domain/value-objects/visit-task.vo';
import { VisitWindow } from '../domain/value-objects/visit-window.vo';
import { VitalsReading } from '../domain/value-objects/vitals-reading.vo';

export const FIXED_NOW = new Date('2026-07-12T12:00:00.000Z');
export const fixedClock: Clock = { now: () => FIXED_NOW };

/** A ConfigService that only answers the geofence radius the use cases read. */
export function fakeGeofenceConfig(radiusMeters = 150): ConfigService {
  return { getOrThrow: () => ({ radiusMeters }) } as unknown as ConfigService;
}

interface BuildVisitOptions {
  id?: string;
  caregiverId?: string;
  careRecipientId?: string;
  subscriptionId?: string | null;
  date?: string;
  startMinute?: number;
  endMinute?: number;
  type?: VisitType;
  priority?: VisitPriority;
  status?: VisitStatus;
  tasks?: {
    label: string;
    completed: boolean;
    completedAt?: Date | null;
    durationMinutes?: number | null;
  }[];
  specialInstructions?: string[];
  medicationAdministrations?: MedicationAdministration[];
  vitals?: VitalsReading[];
  breaks?: VisitBreak[];
  notes?: VisitNote[];
  photoKeys?: string[];
  observation?: VisitObservation;
  clockInAt?: Date | null;
  clockOutAt?: Date | null;
}

/** Build a Visit aggregate for specs, in any status. */
export function buildVisit(options: BuildVisitOptions = {}): Visit {
  const id = options.id ?? 'visit-1';
  const caregiverId = options.caregiverId ?? 'caregiver-1';
  const careRecipientId = options.careRecipientId ?? 'recipient-1';
  const scheduledDate = new Date(`${options.date ?? '2026-07-12'}T00:00:00.000Z`);
  const window = VisitWindow.create(options.startMinute ?? 9 * 60, options.endMinute ?? 10 * 60);
  const type = options.type ?? VisitType.PersonalCare;
  const priority = options.priority ?? VisitPriority.Normal;
  const tasks = (options.tasks ?? []).map((task) =>
    VisitTask.create({
      label: task.label,
      completed: task.completed,
      completedAt: task.completedAt ?? null,
      durationMinutes: task.durationMinutes ?? null,
    }),
  );

  const visit = Visit.schedule({
    id,
    caregiverId,
    careRecipientId,
    scheduledDate,
    window,
    type,
    priority,
    tasks,
    specialInstructions: options.specialInstructions ?? [],
    now: FIXED_NOW,
  });

  const status = options.status ?? VisitStatus.Scheduled;
  if (status === VisitStatus.Scheduled) {
    return visit;
  }

  return Visit.rehydrate(id, {
    caregiverId,
    assignedAt: FIXED_NOW,
    careRecipientId,
    subscriptionId: options.subscriptionId ?? null,
    scheduledDate,
    window,
    type,
    priority,
    status,
    tasks,
    specialInstructions: visit.specialInstructions,
    medicationAdministrations: options.medicationAdministrations ?? [],
    vitals: options.vitals ?? [],
    breaks: options.breaks ?? [],
    notes: options.notes ?? [],
    photoKeys: options.photoKeys ?? [],
    observation: options.observation ?? VisitObservation.empty(),
    clockInAt: options.clockInAt ?? null,
    clockOutAt: options.clockOutAt ?? null,
    arrivalLocation: null,
    createdAt: visit.createdAt,
    updatedAt: visit.updatedAt,
  });
}

/** Build a recipient snapshot for the directory double. */
export function buildSnapshot(overrides: Partial<RecipientSnapshot> = {}): RecipientSnapshot {
  return {
    id: 'recipient-1',
    ownerId: 'owner-1',
    name: 'Eleanor Ross',
    gender: 'FEMALE',
    dateOfBirth: new Date('1944-01-01T00:00:00.000Z'),
    fullAddress: '123 Maple Street, Sunnyvale, CA 94086',
    careNeeds: ['MEAL_PREPARATION', 'HOUSEKEEPING'],
    medicalConditions: ['Diabetes', 'High Fall Risk'],
    allergies: ['Penicillin Allergy'],
    medications: [
      { id: 'med-1', name: 'Metformin', dose: '500 mg', scheduleMinute: 510 },
      { id: 'med-2', name: 'Amlodipine', dose: '5 mg', scheduleMinute: 540 },
    ],
    photoKey: null,
    latitude: 37.3861,
    longitude: -122.0839,
    ...overrides,
  };
}

export class InMemoryVisitRepository implements VisitRepository {
  public readonly store = new Map<string, Visit>();

  save(visit: Visit): Promise<void> {
    this.store.set(visit.id, visit);
    return Promise.resolve();
  }

  findById(id: string): Promise<Visit | null> {
    return Promise.resolve(this.store.get(id) ?? null);
  }

  listForCaregiverInRange(caregiverId: string, from: Date, to: Date): Promise<Visit[]> {
    const matches = [...this.store.values()]
      .filter(
        (visit) =>
          visit.caregiverId === caregiverId &&
          visit.scheduledDate.getTime() >= from.getTime() &&
          visit.scheduledDate.getTime() <= to.getTime(),
      )
      .sort((a, b) => {
        const byDate = a.scheduledDate.getTime() - b.scheduledDate.getTime();
        return byDate !== 0 ? byDate : a.window.startMinute - b.window.startMinute;
      });
    return Promise.resolve(matches);
  }

  listForCareRecipientsInRange(careRecipientIds: string[], from: Date, to: Date): Promise<Visit[]> {
    const ids = new Set(careRecipientIds);
    const matches = [...this.store.values()]
      .filter(
        (visit) =>
          ids.has(visit.careRecipientId) &&
          visit.scheduledDate.getTime() >= from.getTime() &&
          visit.scheduledDate.getTime() <= to.getTime(),
      )
      .sort((a, b) => {
        const byDate = a.scheduledDate.getTime() - b.scheduledDate.getTime();
        return byDate !== 0 ? byDate : a.window.startMinute - b.window.startMinute;
      });
    return Promise.resolve(matches);
  }

  listForDateRange(from: Date, to: Date): Promise<Visit[]> {
    const matches = [...this.store.values()]
      .filter(
        (visit) =>
          visit.scheduledDate.getTime() >= from.getTime() &&
          visit.scheduledDate.getTime() <= to.getTime(),
      )
      .sort((a, b) => {
        const byDate = a.scheduledDate.getTime() - b.scheduledDate.getTime();
        return byDate !== 0 ? byDate : a.window.startMinute - b.window.startMinute;
      });
    return Promise.resolve(matches);
  }

  findCurrentForCareRecipient(careRecipientId: string): Promise<Visit | null> {
    const forRecipient = [...this.store.values()]
      .filter((visit) => visit.careRecipientId === careRecipientId)
      .sort((a, b) => {
        const byDate = a.scheduledDate.getTime() - b.scheduledDate.getTime();
        return byDate !== 0 ? byDate : a.window.startMinute - b.window.startMinute;
      });
    const active = forRecipient.find(
      (visit) => visit.status === VisitStatus.InProgress || visit.status === VisitStatus.OnBreak,
    );
    const scheduled = forRecipient.find((visit) => visit.status === VisitStatus.Scheduled);
    return Promise.resolve(active ?? scheduled ?? null);
  }

  listCompletedForCareRecipient(
    careRecipientId: string,
    limit: number,
    offset: number,
  ): Promise<{ visits: Visit[]; total: number }> {
    const completed = [...this.store.values()]
      .filter(
        (visit) =>
          visit.careRecipientId === careRecipientId && visit.status === VisitStatus.Completed,
      )
      .sort((a, b) => {
        const byDate = b.scheduledDate.getTime() - a.scheduledDate.getTime();
        return byDate !== 0 ? byDate : b.window.startMinute - a.window.startMinute;
      });
    return Promise.resolve({
      visits: completed.slice(offset, offset + limit),
      total: completed.length,
    });
  }
}

export class FakeCareRecipientDirectory implements CareRecipientDirectory {
  private readonly snapshots = new Map<string, RecipientSnapshot>();

  add(snapshot: RecipientSnapshot): void {
    this.snapshots.set(snapshot.id, snapshot);
  }

  lookup(ids: string[]): Promise<Map<string, RecipientSnapshot>> {
    const result = new Map<string, RecipientSnapshot>();
    for (const id of ids) {
      const snapshot = this.snapshots.get(id);
      if (snapshot !== undefined) {
        result.set(id, snapshot);
      }
    }
    return Promise.resolve(result);
  }
}

export function sequentialIds(prefix = 'sos'): { generate: () => string } {
  let counter = 0;
  return {
    generate: () => {
      counter += 1;
      return `${prefix}-${counter}`;
    },
  };
}

export class InMemorySosAlertRepository implements SosAlertRepository {
  public readonly store = new Map<string, SosAlert>();

  save(alert: SosAlert): Promise<void> {
    this.store.set(alert.id, alert);
    return Promise.resolve();
  }

  findById(id: string): Promise<SosAlert | null> {
    return Promise.resolve(this.store.get(id) ?? null);
  }

  listActive(): Promise<SosAlert[]> {
    return Promise.resolve(
      [...this.store.values()]
        .filter((a) => a.status === SosAlertStatus.Active)
        .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime()),
    );
  }

  listResolvedSince(since: Date, limit: number): Promise<SosAlert[]> {
    return Promise.resolve(
      [...this.store.values()]
        .filter(
          (a) =>
            a.status === SosAlertStatus.Resolved &&
            a.resolvedAt !== null &&
            a.resolvedAt.getTime() >= since.getTime(),
        )
        .sort((a, b) => (b.resolvedAt as Date).getTime() - (a.resolvedAt as Date).getTime())
        .slice(0, limit),
    );
  }

  get all(): SosAlert[] {
    return [...this.store.values()];
  }
}

export class FakeOwnerContactDirectory implements OwnerContactDirectory {
  private readonly contacts = new Map<string, OwnerContact>();

  set(ownerId: string, contact: OwnerContact): void {
    this.contacts.set(ownerId, contact);
  }

  findContact(ownerId: string): Promise<OwnerContact | null> {
    return Promise.resolve(this.contacts.get(ownerId) ?? null);
  }
}
