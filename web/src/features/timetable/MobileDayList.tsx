import { formatIstTime } from '@/lib/time';
import type { Booking, Examiner, Room, Slot, Student } from '@/lib/api/types';
import { fullExaminerNames } from './helpers';
import type { DayGroup } from './helpers';
import styles from './timetable.module.css';

export interface MobileDayListProps {
  days: ReadonlyArray<DayGroup>;
  bookings: ReadonlyArray<Booking>;
  students: ReadonlyMap<number, Student>;
  examiners: ReadonlyMap<number, Examiner>;
  rooms: ReadonlyMap<number, Room>;
}

export function MobileDayList({
  days,
  bookings,
  students,
  examiners,
  rooms,
}: MobileDayListProps) {
  const bookingsBySlot = new Map<number, Array<Booking>>();
  for (const booking of bookings) {
    const list = bookingsBySlot.get(booking.slot_id);
    if (list) {
      list.push(booking);
    } else {
      bookingsBySlot.set(booking.slot_id, [booking]);
    }
  }

  function renderSlot(slot: Slot) {
    const items = bookingsBySlot.get(slot.id) ?? [];
    return items.map((booking) => {
      const student = students.get(booking.student_id);
      const room = rooms.get(booking.room_id);
      return (
        <div key={booking.student_id} className={styles.mobileRow}>
          <div className={styles.mobileRowTop}>
            <span>
              {formatIstTime(slot.start_at)} to {formatIstTime(slot.end_at)} IST
            </span>
            <span>{room ? room.code : `Room ${booking.room_id}`}</span>
          </div>
          <div className={styles.bookingStudent}>
            <span className={styles.bookingCode}>
              {student?.code ?? `#${booking.student_id}`}
            </span>
            <span>{student?.name ?? 'Unknown student'}</span>
          </div>
          <div className={styles.bookingExaminers}>
            {fullExaminerNames(booking.examiner_ids, examiners)}
          </div>
        </div>
      );
    });
  }

  return (
    <div className={styles.mobileOnly}>
      <p className={styles.mobileReadNotice}>Editing needs a larger screen.</p>
      {days.map((day) => {
        const rows = day.slots.flatMap((slot) => renderSlot(slot));
        return (
          <section key={day.key} className={styles.mobileDayGroup}>
            <h2 className={styles.mobileDayHead}>{day.label}</h2>
            {rows.length > 0 ? (
              rows
            ) : (
              <p className={styles.mobileReadNotice}>No bookings on this day.</p>
            )}
          </section>
        );
      })}
    </div>
  );
}
