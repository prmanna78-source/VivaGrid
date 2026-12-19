import type { Examiner, Move, Room, Slot, Student } from '@/lib/api/types';
import {
  formatBookingLocation,
  fullExaminerNames,
  primaryMoveKind,
} from './helpers';
import styles from './timetable.module.css';

export interface ChangesTableProps {
  moves: ReadonlyArray<Move>;
  students: ReadonlyMap<number, Student>;
  slots: ReadonlyMap<number, Slot>;
  rooms: ReadonlyMap<number, Room>;
  examiners: ReadonlyMap<number, Examiner>;
}

export function ChangesTable({
  moves,
  students,
  slots,
  rooms,
  examiners,
}: ChangesTableProps) {
  if (moves.length === 0) {return null;}

  return (
    <section className={styles.changesSection} aria-label="Changes">
      <h2 className={styles.changesTitle}>Changes</h2>
      <div className={styles.gridColumn}>
        <table className={styles.changesTable}>
          <thead>
            <tr>
              <th>Student</th>
              <th>Kind</th>
              <th>Before</th>
              <th>After</th>
            </tr>
          </thead>
          <tbody>
            {moves.map((move) => {
              const student = students.get(move.student_id);
              const kind = primaryMoveKind(move.kinds);
              const beforeText =
                kind === 'Examiner' && move.before
                  ? fullExaminerNames(move.before.examiner_ids, examiners)
                  : formatBookingLocation(move.before, slots, rooms);
              const afterText =
                kind === 'Examiner' && move.after
                  ? fullExaminerNames(move.after.examiner_ids, examiners)
                  : formatBookingLocation(move.after, slots, rooms);

              return (
                <tr key={move.student_id}>
                  <td>
                    <span className={styles.bookingCode}>
                      {student?.code ?? `#${move.student_id}`}
                    </span>
                    <span>{student?.name ?? 'Unknown student'}</span>
                  </td>
                  <td>{kind}</td>
                  <td>{beforeText}</td>
                  <td className="marked-static">{afterText}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}
