import { formatIstDay, formatIstDayKey, formatIstTime } from '@/lib/time';
import type {
  Booking,
  Conflict,
  Examiner,
  Goal,
  Metrics,
  Move,
  Room,
  RoundDetail,
  Slot,
  Student,
  Timetable,
  Unscheduled,
} from '@/lib/api/types';

export interface DayGroup {
  key: string;
  label: string;
  slots: Array<Slot>;
}

export const GOAL_OPTIONS: ReadonlyArray<{
  value: Goal;
  label: string;
  description: string;
}> = [
  {
    value: 'fairest',
    label: 'Fairest',
    description: 'Spreads vivas evenly across examiners.',
  },
  {
    value: 'fewest_days',
    label: 'Fewest examiner days',
    description: 'Examiners come in on as few days as possible.',
  },
  {
    value: 'earliest',
    label: 'Finish earliest',
    description: 'Vivas sit as early in the round as possible.',
  },
];

export function groupSlotsByDay(slots: ReadonlyArray<Slot>): Array<DayGroup> {
  const sorted = [...slots].sort(
    (a, b) => new Date(a.start_at).getTime() - new Date(b.start_at).getTime(),
  );
  const map = new Map<string, DayGroup>();
  for (const slot of sorted) {
    const key = formatIstDayKey(slot.start_at);
    const existing = map.get(key);
    if (existing) {
      existing.slots.push(slot);
    } else {
      map.set(key, {
        key,
        label: formatIstDay(slot.start_at),
        slots: [slot],
      });
    }
  }
  return Array.from(map.values());
}

export function formatGoalName(goal: string | null | undefined): string {
  if (goal === 'fewest_days') {return 'Fewest examiner days';}
  if (goal === 'earliest') {return 'Finish earliest';}
  if (goal === 'fairest') {return 'Fairest';}
  return 'Fairest';
}

export function formatLoadSummary(metrics: Metrics): string {
  const values = Object.values(metrics.load);
  if (values.length === 0) {return '0';}
  const min = Math.min(...values);
  const max = Math.max(...values);
  const spread = metrics.load_spread.toFixed(1);
  return `${min} to ${max}, spread ${spread}`;
}

export function formatSolveSeconds(solveMs: number): string {
  return `${(solveMs / 1000).toFixed(1)} s`;
}

export function formatElapsedClock(seconds: number): string {
  const whole = Math.max(0, Math.floor(seconds));
  const mins = Math.floor(whole / 60);
  const secs = whole % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

export function isSlotStarted(slot: Slot | undefined, nowMs: number): boolean {
  if (!slot) {return false;}
  return new Date(slot.start_at).getTime() <= nowMs;
}

export function buildSlotMap(slots: ReadonlyArray<Slot>): Map<number, Slot> {
  return new Map(slots.map((slot) => [slot.id, slot]));
}

export function buildStudentMap(students: ReadonlyArray<Student>): Map<number, Student> {
  return new Map(students.map((student) => [student.id, student]));
}

export function buildExaminerMap(examiners: ReadonlyArray<Examiner>): Map<number, Examiner> {
  return new Map(examiners.map((examiner) => [examiner.id, examiner]));
}

export function buildRoomMap(rooms: ReadonlyArray<Room>): Map<number, Room> {
  return new Map(rooms.map((room) => [room.id, room]));
}

export function shortExaminerLabel(
  examinerIds: ReadonlyArray<number>,
  examiners: ReadonlyMap<number, Examiner>,
): string {
  return examinerIds
    .map((id) => {
      const ex = examiners.get(id);
      if (!ex) {return `#${id}`;}
      const parts = ex.name.trim().split(/\s+/);
      return parts.length > 1 ? parts.at(-1) : ex.name;
    })
    .join(', ');
}

export function fullExaminerNames(
  examinerIds: ReadonlyArray<number>,
  examiners: ReadonlyMap<number, Examiner>,
): string {
  return examinerIds
    .map((id) => examiners.get(id)?.name ?? `Examiner ${id}`)
    .join(', ');
}

export function moveKindLabels(
  move: Pick<Move, 'kinds' | 'before' | 'after'>,
): Array<'Time' | 'Room' | 'Examiners'> {
  const labels: Array<'Time' | 'Room' | 'Examiners'> = [];
  if (move.before && move.after) {
    if (move.before.slot_id !== move.after.slot_id) {labels.push('Time');}
    if (move.before.room_id !== move.after.room_id) {labels.push('Room');}
    if (move.before.examiner_ids.join(',') !== move.after.examiner_ids.join(',')) {
      labels.push('Examiners');
    }
  }
  if (labels.length > 0) {return labels;}
  if (move.kinds.includes('time')) {labels.push('Time');}
  if (move.kinds.includes('room')) {labels.push('Room');}
  if (move.kinds.includes('examiner') || move.kinds.includes('examiners')) {
    labels.push('Examiners');
  }
  return labels.length > 0 ? labels : ['Time'];
}

export function formatGoalProgress(goal: Goal): string {
  if (goal === 'fewest_days') {return 'Optimising for the fewest examiner days';}
  if (goal === 'earliest') {return 'Optimising to finish earliest';}
  return 'Optimising for the fairest load';
}

export function slugifyRoundName(name: string): string {
  const slug = name
    .toLowerCase()
    .trim()
    .replaceAll(/[^a-z0-9]+/g, '-')
    .replaceAll(/^-+|-+$/g, '');
  return slug || 'round';
}

export function formatBookingLocation(
  booking: Booking | null,
  slots: ReadonlyMap<number, Slot>,
  rooms: ReadonlyMap<number, Room>,
): string {
  if (!booking) {return 'Unscheduled';}
  const slot = slots.get(booking.slot_id);
  const room = rooms.get(booking.room_id);
  const slotLabel = slot
    ? `${formatIstDay(slot.start_at)}, ${formatIstTime(slot.start_at)}`
    : `Slot ${booking.slot_id}`;
  const roomLabel = room ? room.code : `Room ${booking.room_id}`;
  return `${slotLabel}, ${roomLabel}`;
}

export function formatMoveNote(
  move: Move,
  slots: ReadonlyMap<number, Slot>,
  rooms: ReadonlyMap<number, Room>,
  examiners: ReadonlyMap<number, Examiner>,
): string {
  const { before, after, kinds } = move;
  if (!before && after) {
    return 'Newly placed';
  }
  if (before && !after) {
    return 'Taken off timetable';
  }
  if (!before || !after) {
    return '';
  }
  if (kinds.includes('time') || kinds.includes('room')) {
    return `Moved from ${formatBookingLocation(before, slots, rooms)}`;
  }
  if (kinds.includes('examiner')) {
    return `Examiner changed: ${shortExaminerLabel(before.examiner_ids, examiners)} to ${shortExaminerLabel(after.examiner_ids, examiners)}`;
  }
  return `Moved from ${formatBookingLocation(before, slots, rooms)}`;
}

export function formatMoveTargetNote(
  move: Move,
  slots: ReadonlyMap<number, Slot>,
  rooms: ReadonlyMap<number, Room>,
): string {
  if (!move.after) {return 'Taken off timetable';}
  return `Moved to ${formatBookingLocation(move.after, slots, rooms)}`;
}

export interface HardRuleCheck {
  id: string;
  label: string;
  passed: boolean;
  detail: string | null;
  off?: boolean;
}

const RULE_DEFS: ReadonlyArray<{
  id: string;
  label: string;
  codes: ReadonlyArray<string>;
}> = [
  {
    id: 'student',
    label: 'Student is available and not double-booked.',
    codes: ['STUDENT_UNAVAILABLE', 'STUDENT_BUSY'],
  },
  {
    id: 'room',
    label: 'Room is open and holds one viva at a time.',
    codes: ['ROOM_UNAVAILABLE', 'ROOM_BUSY'],
  },
  {
    id: 'examiner',
    label: 'Both examiners are available and not double-booked.',
    codes: ['EXAMINER_UNAVAILABLE', 'EXAMINER_BUSY'],
  },
  {
    id: 'guide',
    label: 'The student guide is not an examiner.',
    codes: ['GUIDE_AS_EXAMINER'],
  },
  {
    id: 'subject',
    label: 'At least one examiner covers the subject.',
    codes: ['NO_SUBJECT_EXAMINER'],
  },
  {
    id: 'daily_limit',
    label: 'Examiners stay within their daily limit.',
    codes: ['DAILY_LIMIT'],
  },
  {
    id: 'notice',
    label: 'Frozen bookings inside the notice period stay put.',
    codes: ['VIVA_STARTED'],
  },
  {
    id: 'pair',
    label: 'Two distinct active examiners sit on the viva.',
    codes: ['MISSING_EXAMINER', 'DUPLICATE_EXAMINER'],
  },
];

export function evaluateRulesForStudent(
  studentId: number,
  conflicts: ReadonlyArray<Conflict>,
  round: RoundDetail,
): Array<HardRuleCheck> {
  const mine = conflicts.filter((c) => c.student_id === studentId);
  return RULE_DEFS.map((rule) => {
    if (rule.id === 'subject' && !round.require_subject) {
      return {
        id: rule.id,
        label: 'Subject rule is off.',
        passed: true,
        detail: null,
        off: true,
      };
    }
    const hit = mine.find((c) => rule.codes.includes(c.code));
    return {
      id: rule.id,
      label: rule.label,
      passed: !hit,
      detail: hit ? hit.message : null,
    };
  });
}

export function formatHighlightSummary(
  highlight: string,
  timetable: Timetable,
  daySlots: ReadonlyArray<Slot>,
  examiners: ReadonlyMap<number, Examiner>,
  rooms: ReadonlyMap<number, Room>,
  students: ReadonlyMap<number, Student>,
  round: RoundDetail,
): string | null {
  if (!highlight || highlight === 'everyone') {return null;}
  const [kind, rawId] = highlight.split(':');
  const id = Number(rawId);
  if (!Number.isFinite(id)) {return null;}
  const daySlotIds = new Set(daySlots.map((s) => s.id));

  if (kind === 'examiner') {
    const examiner = examiners.get(id);
    if (!examiner) {return null;}
    const countDay = timetable.bookings.filter(
      (b) => daySlotIds.has(b.slot_id) && b.examiner_ids.includes(id),
    ).length;
    const limit = examiner.daily_limit ?? round.daily_limit;
    const dayLabel = daySlots[0] ? formatIstDay(daySlots[0].start_at) : 'this day';
    return `${examiner.name}: ${countDay} ${countDay === 1 ? 'viva' : 'vivas'} on ${dayLabel}, limit ${limit}.`;
  }

  if (kind === 'room') {
    const room = rooms.get(id);
    if (!room) {return null;}
    const countDay = timetable.bookings.filter(
      (b) => daySlotIds.has(b.slot_id) && b.room_id === id,
    ).length;
    const dayLabel = daySlots[0] ? formatIstDay(daySlots[0].start_at) : 'this day';
    return `${room.code} (${room.name}): ${countDay} ${countDay === 1 ? 'viva' : 'vivas'} on ${dayLabel}.`;
  }

  if (kind === 'student') {
    const student = students.get(id);
    if (!student) {return null;}
    const booking = timetable.bookings.find((b) => b.student_id === id);
    if (!booking) {
      return `${student.name}: unscheduled.`;
    }
    return `${student.name}: ${student.subject}.`;
  }

  return null;
}

export function extractNearMissSlotIds(
  unscheduled: Unscheduled,
): Set<number> {
  const result = new Set<number>();
  const candidates = unscheduled.facts.near_miss_slot_ids ?? unscheduled.facts.slot_ids;
  if (Array.isArray(candidates)) {
    for (const item of candidates) {
      if (typeof item === 'number' && Number.isFinite(item)) {
        result.add(item);
      }
    }
  }
  return result;
}
