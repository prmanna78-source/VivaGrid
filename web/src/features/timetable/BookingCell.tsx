import { OctagonAlert, Pin } from 'lucide-react';
import type {
  Booking,
  Conflict,
  Examiner,
  Move,
  Room,
  Slot,
  Student,
} from '@/lib/api/types';
import {
  formatMoveNote,
  formatMoveTargetNote,
  shortExaminerLabel,
} from './helpers';
import styles from './timetable.module.css';

export interface BookingCellProps {
  booking: Booking;
  student: Student | undefined;
  examiners: ReadonlyMap<number, Examiner>;
  slots: ReadonlyMap<number, Slot>;
  rooms: ReadonlyMap<number, Room>;
  conflicts: ReadonlyArray<Conflict>;
  move: Move | undefined;
  started: boolean;
  noticeHours: number;
  selected: boolean;
  highlighted: boolean;
  dimmed: boolean;
  untouchedPreview: boolean;
  animateMove: boolean;
  onSelect: (studentId: number) => void;
}

export function BookingCell({
  booking,
  student,
  examiners,
  slots,
  rooms,
  conflicts,
  move,
  started,
  noticeHours,
  selected,
  highlighted,
  dimmed,
  untouchedPreview,
  animateMove,
  onSelect,
}: BookingCellProps) {
  const hasConflict = conflicts.length > 0;
  const isMoved = Boolean(move && move.after);
  const moveNote = move
    ? formatMoveNote(move, slots, rooms, examiners)
    : '';

  const classNames = [
    styles.bookingCard,
    booking.frozen ? 'hatch' : '',
    isMoved ? (animateMove ? 'marked' : 'marked-static') : '',
    booking.pinned ? styles.bookingPinned : '',
    hasConflict ? styles.bookingConflict : '',
    started ? styles.bookingStarted : '',
    selected ? styles.bookingSelected : '',
    highlighted ? styles.bookingHighlighted : '',
    dimmed ? styles.bookingDimmed : '',
    untouchedPreview ? styles.bookingUntouchedPreview : '',
  ]
    .filter(Boolean)
    .join(' ');

  const tooltipParts: Array<string> = [];
  if (booking.pinned) {
    tooltipParts.push('Pinned. Repairs and new runs leave it alone.');
  }
  if (booking.frozen) {
    tooltipParts.push(
      `Starts within the notice period (${noticeHours} h). Repairs never move it.`,
    );
  }

  return (
    <button
      type="button"
      className={classNames}
      title={tooltipParts.length > 0 ? tooltipParts.join(' ') : undefined}
      aria-pressed={selected}
      onClick={() => onSelect(booking.student_id)}
    >
      <span className={styles.bookingTop}>
        <span className={styles.bookingStudent}>
          <span className={styles.bookingCode}>
            {student?.code ?? `#${booking.student_id}`}
          </span>
          <span>{student?.name ?? 'Unknown student'}</span>
        </span>
        <span className={styles.bookingIcons}>
          {hasConflict ? (
            <OctagonAlert
              size={14}
              strokeWidth={1.5}
              className={styles.bookingConflictIcon}
              aria-label="Conflict"
            />
          ) : null}
          {booking.pinned ? (
            <Pin size={14} strokeWidth={1.5} aria-label="Pinned" />
          ) : null}
        </span>
      </span>

      <span className={styles.bookingExaminers}>
        {shortExaminerLabel(booking.examiner_ids, examiners)}
      </span>

      {moveNote ? <span className={styles.bookingNote}>{moveNote}</span> : null}

      {hasConflict ? (
        <span className={styles.bookingConflictText}>{conflicts[0].message}</span>
      ) : null}

      {started ? (
        <span className={styles.bookingTag}>Started</span>
      ) : booking.frozen ? (
        <span className={styles.bookingTag}>Frozen</span>
      ) : null}
    </button>
  );
}

export interface GhostCellProps {
  move: Move;
  student: Student | undefined;
  slots: ReadonlyMap<number, Slot>;
  rooms: ReadonlyMap<number, Room>;
}

export function GhostCell({ move, student, slots, rooms }: GhostCellProps) {
  return (
    <div className={styles.ghostCard}>
      <span className={styles.ghostCode}>
        {student?.code ?? `#${move.student_id}`} {student?.name ?? ''}
      </span>
      <span className={styles.ghostNote}>
        {formatMoveTargetNote(move, slots, rooms)}
      </span>
    </div>
  );
}
