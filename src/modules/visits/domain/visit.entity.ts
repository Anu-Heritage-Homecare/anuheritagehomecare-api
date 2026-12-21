import { AggregateRoot } from '@shared/domain/aggregate-root.base';
import { Coordinates } from '@shared/domain/coordinates.vo';
import { OutsideGeofenceException, ValidationException } from '@shared/domain/domain-exception';
import { MedicationAdministrationOutcome } from './medication-administration-outcome.enum';
import { NoteAudience } from './note-audience.enum';
import { VisitPriority } from './visit-priority.enum';
import { VisitStatus } from './visit-status.enum';
import { VisitType } from './visit-type.enum';
import { MedicationAdministration } from './value-objects/medication-administration.vo';
import { VisitBreak } from './value-objects/visit-break.vo';
import { VisitNote } from './value-objects/visit-note.vo';
import { VisitNoteReply } from './value-objects/visit-note-reply.vo';
import { VisitTask } from './value-objects/visit-task.vo';
import { VisitWindow } from './value-objects/visit-window.vo';
import { VisitObservation } from './value-objects/visit-observation.vo';
import { VitalsReading } from './value-objects/vitals-reading.vo';

interface VisitProps {
  // DB generated reference number, present only once persisted (absent/null for a
  // new, not yet saved visit). Behind the VIS-<country>-<year>-<sequence> code.
  sequence?: number | null;
  caregiverId: string | null;
  assignedAt: Date | null;
  careRecipientId: string;
  // The subscription this visit draws its hours from, when it is subscription
  // care; null for a one off or unlinked visit. Set when the office schedules it.
  subscriptionId: string | null;
  scheduledDate: Date;
  window: VisitWindow;
  type: VisitType;
  priority: VisitPriority;
  status: VisitStatus;
  tasks: VisitTask[];
  specialInstructions: string[];
  medicationAdministrations: MedicationAdministration[];
  vitals: VitalsReading[];
  breaks: VisitBreak[];
  notes: VisitNote[];
  photoKeys: string[];
  observation: VisitObservation;
  clockInAt: Date | null;
  clockOutAt: Date | null;
  arrivalLocation: Coordinates | null;
  createdAt: Date;
  updatedAt: Date;
}

/**
 * A snapshot of which parts of the visit record the caregiver has filled in,
 * surfaced on the pre completion review screen. It reports state, it does not
 * gate completion: a caregiver may still end a visit with optional items unfilled.
 */
export interface VisitCompletionChecklist {
  tasksTotal: number;
  tasksCompleted: number;
  allTasksCompleted: boolean;
  medicationGiven: boolean;
  vitalsRecorded: boolean;
  notesAdded: boolean;
  familyNoteAdded: boolean;
  photosUploaded: boolean;
}

/** Text of a note plus who it is for, as the caregiver adds it to the feed. */
export interface AddNoteInput {
  id: string;
  authorId: string;
  audience: NoteAudience;
  text: string;
  now: Date;
}

const MAX_INSTRUCTION_LENGTH = 300;
const MAX_INSTRUCTIONS = 50;
const MAX_PHOTOS = 20;
const MAX_PHOTO_KEY_LENGTH = 500;

/**
 * Visit aggregate root: one scheduled care session for a care recipient, carried
 * out by a caregiver. It owns its checklist of tasks and its special
 * instructions; the recipient's own details (identity, health, address) live in
 * the care recipients context and are read from there, never duplicated here.
 *
 * The factory creates a SCHEDULED visit; the caregiver then moves it through its
 * lifecycle with the geofenced `clockIn` and the completing `clockOut`. All
 * construction goes through factory methods so the aggregate is never in an
 * invalid state.
 */
export class Visit extends AggregateRoot<string> {
  private props: VisitProps;

  private constructor(id: string, props: VisitProps) {
    super(id);
    this.props = props;
  }

  /** Plan a new visit for a caregiver on a given day and time window. */
  public static schedule(params: {
    id: string;
    caregiverId: string;
    careRecipientId: string;
    subscriptionId?: string | null;
    scheduledDate: Date;
    window: VisitWindow;
    type: VisitType;
    priority?: VisitPriority;
    tasks?: VisitTask[];
    specialInstructions?: string[];
    now: Date;
  }): Visit {
    return new Visit(params.id, {
      caregiverId: params.caregiverId,
      assignedAt: params.now,
      careRecipientId: params.careRecipientId,
      subscriptionId: params.subscriptionId ?? null,
      scheduledDate: Visit.assertValidDate(params.scheduledDate),
      window: params.window,
      type: params.type,
      priority: params.priority ?? VisitPriority.Normal,
      status: VisitStatus.Scheduled,
      tasks: params.tasks ?? [],
      specialInstructions: Visit.cleanInstructions(params.specialInstructions),
      medicationAdministrations: [],
      vitals: [],
      breaks: [],
      notes: [],
      photoKeys: [],
      observation: VisitObservation.empty(),
      clockInAt: null,
      clockOutAt: null,
      arrivalLocation: null,
      createdAt: params.now,
      updatedAt: params.now,
    });
  }

  /**
   * Plan a new visit with no caregiver yet: the office schedules the session and
   * an admin assigns a caregiver later. It appears as Unassigned on the operations
   * schedule until then.
   */
  public static scheduleUnassigned(params: {
    id: string;
    careRecipientId: string;
    subscriptionId?: string | null;
    scheduledDate: Date;
    window: VisitWindow;
    type: VisitType;
    priority?: VisitPriority;
    tasks?: VisitTask[];
    specialInstructions?: string[];
    now: Date;
  }): Visit {
    return new Visit(params.id, {
      sequence: null,
      caregiverId: null,
      assignedAt: null,
      careRecipientId: params.careRecipientId,
      subscriptionId: params.subscriptionId ?? null,
      scheduledDate: Visit.assertValidDate(params.scheduledDate),
      window: params.window,
      type: params.type,
      priority: params.priority ?? VisitPriority.Normal,
      status: VisitStatus.Scheduled,
      tasks: params.tasks ?? [],
      specialInstructions: Visit.cleanInstructions(params.specialInstructions),
      medicationAdministrations: [],
      vitals: [],
      breaks: [],
      notes: [],
      photoKeys: [],
      observation: VisitObservation.empty(),
      clockInAt: null,
      clockOutAt: null,
      arrivalLocation: null,
      createdAt: params.now,
      updatedAt: params.now,
    });
  }

  /** Rehydrate an existing visit from persistence without emitting events. */
  public static rehydrate(id: string, props: VisitProps): Visit {
    return new Visit(id, props);
  }

  /**
   * Assign (or reassign) the caregiver who will carry out this visit, stamping
   * when the assignment was made. Only a visit that has not yet started can be
   * assigned; once it is under way or finished the caregiver is fixed.
   */
  public assignCaregiver(caregiverId: string, now: Date): void {
    if (this.props.status !== VisitStatus.Scheduled) {
      throw new ValidationException('Only a scheduled visit can be assigned a caregiver');
    }
    const trimmed = caregiverId.trim();
    if (trimmed.length === 0) {
      throw new ValidationException('A caregiver is required');
    }
    this.props.caregiverId = trimmed;
    this.props.assignedAt = now;
    this.props.updatedAt = now;
  }

  /**
   * Take the caregiver off a scheduled visit, returning it to Unassigned. Used
   * when a caregiver leaves the care team and their future visits are released
   * for the office to restaff. A visit already under way or finished keeps its
   * caregiver.
   */
  public unassignCaregiver(now: Date): void {
    if (this.props.status !== VisitStatus.Scheduled) {
      throw new ValidationException('Only a scheduled visit can be unassigned');
    }
    this.props.caregiverId = null;
    this.props.assignedAt = null;
    this.props.updatedAt = now;
  }

  /**
   * Clock in on arrival. The caregiver's current position must fall inside the
   * geofence around the recipient's pinned address, and the visit must not
   * already be under way or finished. On success the visit starts and the server
   * stamps the arrival time and location.
   */
  public clockIn(params: {
    at: Coordinates;
    geofenceCenter: Coordinates;
    radiusMeters: number;
    now: Date;
  }): void {
    if (this.props.status !== VisitStatus.Scheduled) {
      throw new ValidationException('This visit cannot be clocked into');
    }
    if (!params.geofenceCenter.isWithinMeters(params.at, params.radiusMeters)) {
      throw new OutsideGeofenceException();
    }
    this.props.status = VisitStatus.InProgress;
    this.props.clockInAt = params.now;
    this.props.arrivalLocation = params.at;
    this.props.updatedAt = params.now;
  }

  /** Clock out, completing a visit that is under way. */
  public clockOut(now: Date): void {
    if (this.props.status === VisitStatus.OnBreak) {
      throw new ValidationException('End your break before ending the visit');
    }
    if (this.props.status !== VisitStatus.InProgress) {
      throw new ValidationException('You must clock in before clocking out');
    }
    this.props.status = VisitStatus.Completed;
    this.props.clockOutAt = now;
    this.props.updatedAt = now;
  }

  /**
   * Cancel a scheduled visit, for example when the recipient is discharged or a
   * shift is called off. Only a visit that has not started can be cancelled.
   */
  public cancel(now: Date): void {
    if (this.props.status !== VisitStatus.Scheduled) {
      throw new ValidationException('Only a scheduled visit can be cancelled');
    }
    this.props.status = VisitStatus.Cancelled;
    this.props.updatedAt = now;
  }

  /**
   * Move a scheduled visit to a new day and/or time window. Only a visit that has
   * not started can be rescheduled; once it is under way or finished the timing is
   * fixed. The window invariants are enforced by the VisitWindow value object.
   */
  public reschedule(scheduledDate: Date, window: VisitWindow, now: Date): void {
    if (this.props.status !== VisitStatus.Scheduled) {
      throw new ValidationException('Only a scheduled visit can be rescheduled');
    }
    this.props.scheduledDate = Visit.assertValidDate(scheduledDate);
    this.props.window = window;
    this.props.updatedAt = now;
  }

  /**
   * Edit the planned details of a scheduled visit from the admin back office: the
   * service type, the priority, the checklist of tasks and the special instructions.
   * Only a visit that has not started can be edited; a provided field replaces the
   * current value, an omitted one is left untouched.
   */
  public reviseDetails(
    params: {
      type?: VisitType;
      priority?: VisitPriority;
      tasks?: VisitTask[];
      specialInstructions?: string[];
    },
    now: Date,
  ): void {
    if (this.props.status !== VisitStatus.Scheduled) {
      throw new ValidationException('Only a scheduled visit can be edited');
    }
    if (params.type !== undefined) {
      this.props.type = params.type;
    }
    if (params.priority !== undefined) {
      this.props.priority = params.priority;
    }
    if (params.tasks !== undefined) {
      this.props.tasks = params.tasks;
    }
    if (params.specialInstructions !== undefined) {
      this.props.specialInstructions = Visit.cleanInstructions(params.specialInstructions);
    }
    this.props.updatedAt = now;
  }

  /** Begin a break. The visit must be under way; it moves to ON_BREAK. */
  public startBreak(now: Date): void {
    if (this.props.status !== VisitStatus.InProgress) {
      throw new ValidationException('The visit must be in progress to take a break');
    }
    this.props.breaks = [...this.props.breaks, VisitBreak.open(now)];
    this.props.status = VisitStatus.OnBreak;
    this.props.updatedAt = now;
  }

  /** End the open break, returning the visit to IN_PROGRESS. */
  public endBreak(now: Date): void {
    if (this.props.status !== VisitStatus.OnBreak) {
      throw new ValidationException('The visit is not currently on a break');
    }
    this.props.breaks = this.props.breaks.map((entry) => (entry.isOpen ? entry.close(now) : entry));
    this.props.status = VisitStatus.InProgress;
    this.props.updatedAt = now;
  }

  /**
   * Record what the caregiver did with one scheduled medication. Idempotent per
   * medication: recording the same one again overwrites the previous outcome.
   * The medication id is validated against the recipient's schedule by the use
   * case; the visit only records the reference and the outcome.
   */
  public recordMedication(params: {
    medicationId: string;
    outcome: MedicationAdministrationOutcome;
    note?: string | null;
    visitTaskPosition?: number | null;
    now: Date;
  }): MedicationAdministration {
    this.assertInProgress('recording medication');
    const administration = MedicationAdministration.create({
      medicationId: params.medicationId,
      outcome: params.outcome,
      note: params.note,
      visitTaskPosition: params.visitTaskPosition,
      recordedAt: params.now,
    });
    this.props.medicationAdministrations = [
      ...this.props.medicationAdministrations.filter(
        (existing) => existing.medicationId !== params.medicationId,
      ),
      administration,
    ];
    this.props.updatedAt = params.now;
    return administration;
  }

  /** Append a set of vital signs recorded during the visit. */
  public recordVitals(reading: VitalsReading, now: Date): void {
    this.assertInProgress('recording vitals');
    this.props.vitals = [...this.props.vitals, reading];
    this.props.updatedAt = now;
  }

  /**
   * Mark a checklist task, identified by its position, complete or not. When
   * completing a task the caregiver may record how long it took in minutes and a
   * note; clearing a task drops the recorded time and duration (the note is kept).
   * Completing a task that was never started stamps the start time too, so the
   * record always has a coherent started then completed order. The task's category
   * and planned time (office set) are preserved across the update.
   */
  public setTaskCompletion(
    index: number,
    completed: boolean,
    now: Date,
    durationMinutes: number | null = null,
    note?: string | null,
  ): void {
    this.assertInProgress('updating a task');
    const current = this.taskAt(index);
    this.props.tasks = this.props.tasks.map((task, position) =>
      position === index
        ? VisitTask.create({
            label: current.label,
            category: current.category,
            scheduledMinute: current.scheduledMinute,
            completed,
            completedAt: completed ? now : null,
            startedAt: completed ? (current.startedAt ?? now) : current.startedAt,
            durationMinutes: completed ? durationMinutes : null,
            note: note === undefined ? current.note : note,
          })
        : task,
    );
    this.props.updatedAt = now;
  }

  /**
   * Mark a checklist task as started (the caregiver is working on it now), stamping
   * the start time so the admin can show an in progress "Ongoing" state. Idempotent:
   * a task that already has a start time keeps its original one. Everything else on
   * the task is preserved.
   */
  public startTask(index: number, now: Date): void {
    this.assertInProgress('starting a task');
    const current = this.taskAt(index);
    if (current.completed || current.startedAt !== null) {
      return;
    }
    this.props.tasks = this.props.tasks.map((task, position) =>
      position === index
        ? VisitTask.create({
            label: current.label,
            category: current.category,
            scheduledMinute: current.scheduledMinute,
            completed: false,
            startedAt: now,
            note: current.note,
          })
        : task,
    );
    this.props.updatedAt = now;
  }

  private taskAt(index: number): VisitTask {
    if (!Number.isInteger(index) || index < 0 || index >= this.props.tasks.length) {
      throw new ValidationException('That task does not exist on this visit');
    }
    return this.props.tasks[index];
  }

  /** Append a note to the visit's notes feed and return it. */
  public addNote(params: AddNoteInput): VisitNote {
    this.assertInProgress('adding a note');
    const note = VisitNote.createCaregiverNote({
      id: params.id,
      authorId: params.authorId,
      audience: params.audience,
      text: params.text,
      createdAt: params.now,
    });
    this.props.notes = [...this.props.notes, note];
    this.props.updatedAt = params.now;
    return note;
  }

  /**
   * Add an office coordinator's note to the visit (from the admin review surface).
   * Not bound to the shift, so it is allowed whatever the visit status.
   */
  public addCoordinatorNote(params: {
    id: string;
    authorAdminId: string;
    authorName: string;
    authorRole: string;
    text: string;
    now: Date;
  }): VisitNote {
    const note = VisitNote.createCoordinatorNote({
      id: params.id,
      authorAdminId: params.authorAdminId,
      authorName: params.authorName,
      authorRole: params.authorRole,
      text: params.text,
      createdAt: params.now,
    });
    this.props.notes = [...this.props.notes, note];
    this.props.updatedAt = params.now;
    return note;
  }

  /** A coordinator acknowledges a note (reviewed). */
  public acknowledgeNote(noteId: string, byName: string, now: Date): void {
    this.replaceNote(noteId, (note) => note.acknowledge(byName, now), now);
  }

  /** Flag a note for coordinator attention. */
  public flagNote(noteId: string, now: Date): void {
    this.replaceNote(noteId, (note) => note.flagForCoordinator(now), now);
  }

  /** Edit a coordinator note's text. */
  public editNote(noteId: string, text: string, now: Date): void {
    this.replaceNote(noteId, (note) => note.edit(text, now), now);
  }

  /** Append a reply to a note. */
  public replyToNote(noteId: string, reply: VisitNoteReply, now: Date): void {
    this.replaceNote(noteId, (note) => note.reply(reply), now);
  }

  private replaceNote(noteId: string, change: (note: VisitNote) => VisitNote, now: Date): void {
    const index = this.props.notes.findIndex((note) => note.id === noteId);
    if (index === -1) {
      throw new ValidationException('That note does not exist on this visit');
    }
    this.props.notes = this.props.notes.map((note, position) =>
      position === index ? change(note) : note,
    );
    this.props.updatedAt = now;
  }

  /** Replace the visit's attached photo keys. */
  public savePhotos(params: { photoKeys?: string[]; now: Date }): void {
    this.assertInProgress('saving photos');
    this.props.photoKeys = Visit.cleanPhotoKeys(params.photoKeys);
    this.props.updatedAt = params.now;
  }

  /** Record the caregiver's qualitative observations (replaces the set). */
  public setObservations(observation: VisitObservation, now: Date): void {
    this.assertInProgress('recording observations');
    this.props.observation = observation;
    this.props.updatedAt = now;
  }

  private assertInProgress(action: string): void {
    if (this.props.status !== VisitStatus.InProgress) {
      throw new ValidationException(`The visit must be in progress before ${action}`);
    }
  }

  private static cleanPhotoKeys(raw: string[] | undefined): string[] {
    const keys = raw ?? [];
    if (keys.length > MAX_PHOTOS) {
      throw new ValidationException('Too many photos attached to the visit');
    }
    const cleaned = keys.map((key) => key.trim()).filter((key) => key.length > 0);
    for (const key of cleaned) {
      if (key.length > MAX_PHOTO_KEY_LENGTH) {
        throw new ValidationException('A photo key exceeds the maximum length');
      }
    }
    return cleaned;
  }

  private static assertValidDate(value: Date): Date {
    if (Number.isNaN(value.getTime())) {
      throw new ValidationException('The visit date is not valid');
    }
    return value;
  }

  private static cleanInstructions(raw: string[] | undefined): string[] {
    const items = raw ?? [];
    if (items.length > MAX_INSTRUCTIONS) {
      throw new ValidationException('Too many special instructions');
    }
    const cleaned = items.map((item) => item.trim()).filter((item) => item.length > 0);
    for (const item of cleaned) {
      if (item.length > MAX_INSTRUCTION_LENGTH) {
        throw new ValidationException('A special instruction exceeds the maximum length');
      }
    }
    return cleaned;
  }

  /** The assigned caregiver, or null while the visit is unassigned. */
  public get caregiverId(): string | null {
    return this.props.caregiverId;
  }

  /** Whether a caregiver has been assigned to this visit. */
  public get isAssigned(): boolean {
    return this.props.caregiverId !== null;
  }

  /** When a caregiver was assigned, or null while the visit is unassigned. */
  public get assignedAt(): Date | null {
    return this.props.assignedAt;
  }

  public get careRecipientId(): string {
    return this.props.careRecipientId;
  }

  public get subscriptionId(): string | null {
    return this.props.subscriptionId;
  }

  public get scheduledDate(): Date {
    return this.props.scheduledDate;
  }

  /** DB generated reference number; null for a visit that has not been persisted. */
  public get sequence(): number | null {
    return this.props.sequence ?? null;
  }

  public get window(): VisitWindow {
    return this.props.window;
  }

  public get type(): VisitType {
    return this.props.type;
  }

  public get priority(): VisitPriority {
    return this.props.priority;
  }

  public get status(): VisitStatus {
    return this.props.status;
  }

  public get tasks(): VisitTask[] {
    return [...this.props.tasks];
  }

  public get specialInstructions(): string[] {
    return [...this.props.specialInstructions];
  }

  public get medicationAdministrations(): MedicationAdministration[] {
    return [...this.props.medicationAdministrations];
  }

  public get vitals(): VitalsReading[] {
    return [...this.props.vitals];
  }

  public get observation(): VisitObservation {
    return this.props.observation;
  }

  public get notes(): VisitNote[] {
    return [...this.props.notes];
  }

  public get photoKeys(): string[] {
    return [...this.props.photoKeys];
  }

  public get breaks(): VisitBreak[] {
    return [...this.props.breaks];
  }

  /** Total whole seconds spent on closed breaks during the visit. */
  public get breakSeconds(): number {
    return this.props.breaks.reduce((total, entry) => total + entry.durationSeconds, 0);
  }

  /**
   * Whole seconds actively spent on the visit: arrival to departure, less any
   * break time. Null until the visit has both a clock in and a clock out, so it
   * only reads once the visit is completed.
   */
  public get activeSeconds(): number | null {
    if (this.props.clockInAt === null || this.props.clockOutAt === null) {
      return null;
    }
    const elapsed = Math.floor(
      (this.props.clockOutAt.getTime() - this.props.clockInAt.getTime()) / 1000,
    );
    return Math.max(0, elapsed - this.breakSeconds);
  }

  /** Which parts of the visit record are filled in, for the review screen. */
  public get completionChecklist(): VisitCompletionChecklist {
    const tasksTotal = this.props.tasks.length;
    const tasksCompleted = this.props.tasks.filter((task) => task.completed).length;
    return {
      tasksTotal,
      tasksCompleted,
      allTasksCompleted: tasksTotal > 0 && tasksCompleted === tasksTotal,
      medicationGiven: this.props.medicationAdministrations.length > 0,
      vitalsRecorded: this.props.vitals.length > 0,
      notesAdded: this.props.notes.length > 0,
      familyNoteAdded: this.props.notes.some((note) => note.audience === NoteAudience.Family),
      photosUploaded: this.props.photoKeys.length > 0,
    };
  }

  /** When the current open break began, or null if the visit is not on break. */
  public get onBreakSince(): Date | null {
    const open = this.props.breaks.find((entry) => entry.isOpen);
    return open === undefined ? null : open.startedAt;
  }

  public get clockInAt(): Date | null {
    return this.props.clockInAt;
  }

  public get clockOutAt(): Date | null {
    return this.props.clockOutAt;
  }

  public get arrivalLocation(): Coordinates | null {
    return this.props.arrivalLocation;
  }

  public get createdAt(): Date {
    return this.props.createdAt;
  }

  public get updatedAt(): Date {
    return this.props.updatedAt;
  }
}
