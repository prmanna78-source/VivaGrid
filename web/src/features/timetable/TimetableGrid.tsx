'use client';

import type { KeyboardEvent } from 'react';
import { formatIstDay, formatIstTime } from '@/lib/time';
import type {
  Booking,
  Conflict,
  Examiner,
  Move,
  Room,
  Slot,
  Student,
} from '@/lib/api/types';
import { BookingCell, GhostCell } from './BookingCell';
import { isSlotStarted } from './helpers';
import styles from './timetable.module.css';

export interface TimetableGridProps {
  daySlots: ReadonlyArray<Slot>;
  roomsList: ReadonlyArray<Room>;
  bookings: ReadonlyArray<Booking>;
  moves: ReadonlyArray<Move>;
  conflicts: ReadonlyArray<Conflict>;
  students: ReadonlyMap<number, Student>;
  examiners: ReadonlyMap<number, Examiner>;
  slots: ReadonlyMap<number, Slot>;
  rooms: ReadonlyMap<number, Room>;
  selectedStudentId: number | null;
  highlight: string;
  previewFilter: 'all' | 'moved' | 'untouched';
  isPreview: boolean;
  animateMove: boolean;
  noticeHours: number;
  nowMs: number;
  nearMissSlots: ReadonlySet<number>;
  placingStudentId: number | null;
  validOptions: ReadonlyArray<Booking>;
  onSelectBooking: (studentId: number) => void;
  onPickTargetCell: (slotId: number, roomId: number) => void;
  onCancelPlace: () => void;
  onAnnounce: (message: string) => void;
}

function matchesHighlight(booking: Booking, highlight: string): boolean {
  if (!highlight || highlight === 'everyone') {return true;}
  const [kind, rawId] = highlight.split(':');
  const id = Number(rawId);
  if (!Number.isFinite(id)) {return true;}
  if (kind === 'examiner') {return booking.examiner_ids.includes(id);}
  if (kind === 'room') {return booking.room_id === id;}
  if (kind === 'student') {return booking.student_id === id;}
  return true;
}

export function TimetableGrid({
  daySlots,
  roomsList,
  bookings,
  moves,
  conflicts,
  students,
  examiners,
  slots,
  rooms,
  selectedStudentId,
  highlight,
  previewFilter,
  isPreview,
  animateMove,
  noticeHours,
  nowMs,
  nearMissSlots,
  placingStudentId,
  validOptions,
  onSelectBooking,
  onPickTargetCell,
  onCancelPlace,
  onAnnounce,
}: TimetableGridProps) {
  const moveByStudent = new Map<number, Move>();
  for (const move of moves) {
    moveByStudent.set(move.student_id, move);
  }

  const bookingGrid = new Map<string, Array<Booking>>();
  for (const booking of bookings) {
    const key = `${booking.slot_id}:${booking.room_id}`;
    const list = bookingGrid.get(key);
    if (list) {
      list.push(booking);
    } else {
      bookingGrid.set(key, [booking]);
    }
  }

  const ghostGrid = new Map<string, Array<Move>>();
  if (isPreview) {
    for (const move of moves) {
      if (!move.before) {continue;}
      const movedLocation =
        !move.after ||
        move.before.slot_id !== move.after.slot_id ||
        move.before.room_id !== move.after.room_id;
      if (!movedLocation) {continue;}
      const key = `${move.before.slot_id}:${move.before.room_id}`;
      const list = ghostGrid.get(key);
      if (list) {
        list.push(move);
      } else {
        ghostGrid.set(key, [move]);
      }
    }
  }

  const conflictsByStudent = new Map<number, Array<Conflict>>();
  for (const conflict of conflicts) {
    const list = conflictsByStudent.get(conflict.student_id);
    if (list) {
      list.push(conflict);
    } else {
      conflictsByStudent.set(conflict.student_id, [conflict]);
    }
  }

  const validTargetKeys = new Map<string, Array<Booking>>();
  for (const option of validOptions) {
    const key = `${option.slot_id}:${option.room_id}`;
    const list = validTargetKeys.get(key);
    if (list) {
      list.push(option);
    } else {
      validTargetKeys.set(key, [option]);
    }
  }

  const isHighlighting = highlight !== 'everyone';
  const isPlacing = placingStudentId !== null;

  function onTargetKeyDown(event: KeyboardEvent<HTMLButtonElement>) {
    if (event.key === 'Escape') {
      event.preventDefault();
      onCancelPlace();
      return;
    }
    if (
      event.key !== 'ArrowRight' &&
      event.key !== 'ArrowLeft' &&
      event.key !== 'ArrowDown' &&
      event.key !== 'ArrowUp'
    ) {
      return;
    }
    const container = event.currentTarget.closest('table');
    if (!container) {return;}
    const targets = Array.from(
      container.querySelectorAll<HTMLButtonElement>('[data-valid-target="true"]'),
    );
    const index = targets.indexOf(event.currentTarget);
    if (index === -1 || targets.length === 0) {return;}

    event.preventDefault();
    const forward = event.key === 'ArrowRight' || event.key === 'ArrowDown';
    const nextIndex = forward
      ? (index + 1) % targets.length
      : (index - 1 + targets.length) % targets.length;
    targets[nextIndex]?.focus();
  }

  return (
    <div className={styles.gridColumn}>
      <table className={styles.gridTable}>
        <thead>
          <tr>
            <th className={styles.timeHeadCell} scope="col">
              Time
            </th>
            {roomsList.map((room) => (
              <th key={room.id} className={styles.gridHeadCell} scope="col">
                <div>{room.code}</div>
                <div className={styles.roomNameSub}>{room.name}</div>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {daySlots.map((slot) => {
            const started = isSlotStarted(slot, nowMs);
            const isNearMiss = nearMissSlots.has(slot.id);
            return (
              <tr key={slot.id}>
                <th className={styles.timeCell} scope="row">
                  {formatIstTime(slot.start_at)}
                </th>
                {roomsList.map((room) => {
                  const cellKey = `${slot.id}:${room.id}`;
                  const cellBookings = bookingGrid.get(cellKey) ?? [];
                  const cellGhosts = ghostGrid.get(cellKey) ?? [];
                  const cellValidOptions = validTargetKeys.get(cellKey) ?? [];

                  const visibleBookings = cellBookings.filter((booking) => {
                    if (!isPreview || previewFilter === 'all') {return true;}
                    const moved = moveByStudent.has(booking.student_id);
                    return previewFilter === 'moved' ? moved : !moved;
                  });

                  const showGhost =
                    isPreview &&
                    previewFilter !== 'untouched' &&
                    cellGhosts.length > 0;

                  const slotLabel = `${formatIstDay(slot.start_at)} ${formatIstTime(slot.start_at)}, ${room.code}`;

                  return (
                    <td
                      key={room.id}
                      className={[
                        styles.gridSlotCell,
                        isNearMiss ? styles.nearMissSlot : '',
                      ]
                        .filter(Boolean)
                        .join(' ')}
                    >
                      <div className={styles.cellStack}>
                        {visibleBookings.map((booking) => {
                          const move = moveByStudent.get(booking.student_id);
                          const isMoved = Boolean(move && move.after);
                          const hit = matchesHighlight(booking, highlight);
                          const dimmed =
                            (isHighlighting && !hit) || isPlacing;
                          const untouchedPreview =
                            isPreview && previewFilter === 'all' && !isMoved;

                          return (
                            <BookingCell
                              key={booking.student_id}
                              booking={booking}
                              student={students.get(booking.student_id)}
                              examiners={examiners}
                              slots={slots}
                              rooms={rooms}
                              conflicts={
                                conflictsByStudent.get(booking.student_id) ?? []
                              }
                              move={move}
                              started={started}
                              noticeHours={noticeHours}
                              selected={selectedStudentId === booking.student_id}
                              highlighted={isHighlighting && hit}
                              dimmed={dimmed}
                              untouchedPreview={untouchedPreview}
                              animateMove={animateMove}
                              onSelect={onSelectBooking}
                            />
                          );
                        })}

                        {showGhost
                          ? cellGhosts.map((move) => (
                              <GhostCell
                                key={`ghost-${move.student_id}`}
                                move={move}
                                student={students.get(move.student_id)}
                                slots={slots}
                                rooms={rooms}
                              />
                            ))
                          : null}

                        {isPlacing && cellValidOptions.length > 0 ? (
                          <button
                            type="button"
                            data-valid-target="true"
                            className={styles.emptyTargetButton}
                            onKeyDown={onTargetKeyDown}
                            onFocus={() =>
                              onAnnounce(`${slotLabel}. Valid target.`)
                            }
                            onClick={() => onPickTargetCell(slot.id, room.id)}
                          >
                            Place here ({cellValidOptions.length}{' '}
                            {cellValidOptions.length === 1 ? 'pair' : 'pairs'})
                          </button>
                        ) : visibleBookings.length === 0 && !showGhost ? (
                          <div
                            className={[
                              styles.emptySlot,
                              isPlacing ? styles.emptyBlocked : '',
                            ]
                              .filter(Boolean)
                              .join(' ')}
                            aria-hidden="true"
                          />
                        ) : null}
                      </div>
                    </td>
                  );
                })}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
