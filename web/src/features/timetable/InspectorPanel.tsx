import { Check, OctagonAlert } from 'lucide-react';
import { Button } from '@/components/ui';
import { formatIstDay, formatIstTime } from '@/lib/time';
import type {
  Booking,
  Conflict,
  Examiner,
  Room,
  RoundDetail,
  Slot,
  Student,
} from '@/lib/api/types';
import { evaluateRulesForStudent, fullExaminerNames } from './helpers';
import styles from './timetable.module.css';

export interface InspectorPanelProps {
  booking: Booking;
  student: Student | undefined;
  examiners: ReadonlyMap<number, Examiner>;
  slots: ReadonlyMap<number, Slot>;
  rooms: ReadonlyMap<number, Room>;
  conflicts: ReadonlyArray<Conflict>;
  round: RoundDetail;
  isDraft: boolean;
  started: boolean;
  busy: boolean;
  drawerOpen: boolean;
  onBack: () => void;
  onPlaceByHand: (studentId: number) => void;
  onChangeExaminer: (studentId: number) => void;
  onTakeOff: (studentId: number) => void;
  onRecordWithdraw: (studentId: number) => void;
}

export function InspectorPanel({
  booking,
  student,
  examiners,
  slots,
  rooms,
  conflicts,
  round,
  isDraft,
  started,
  busy,
  drawerOpen,
  onBack,
  onPlaceByHand,
  onChangeExaminer,
  onTakeOff,
  onRecordWithdraw,
}: InspectorPanelProps) {
  const slot = slots.get(booking.slot_id);
  const room = rooms.get(booking.room_id);
  const guide = student ? examiners.get(student.guide_id) : undefined;
  const rules = evaluateRulesForStudent(booking.student_id, conflicts, round);

  const panelClasses = [
    styles.marginPanel,
    drawerOpen ? styles.marginPanelOpen : '',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <aside className={panelClasses} aria-label="Booking inspector">
      <div className={styles.marginHead}>
        <h2 className={styles.marginTitle}>Booking</h2>
        <Button variant="quiet" size="compact" onClick={onBack}>
          Back to unscheduled
        </Button>
      </div>

      <div className={styles.marginBody}>
        <dl className={styles.inspectorList}>
          <dt className={styles.inspectorTerm}>Student</dt>
          <dd className={styles.inspectorVal}>
            {student ? `${student.code} ${student.name}` : `#${booking.student_id}`}
          </dd>

          <dt className={styles.inspectorTerm}>Subject</dt>
          <dd className={styles.inspectorVal}>{student?.subject ?? 'Unknown'}</dd>

          <dt className={styles.inspectorTerm}>Time</dt>
          <dd className={styles.inspectorVal}>
            {slot
              ? `${formatIstDay(slot.start_at)}, ${formatIstTime(slot.start_at)} to ${formatIstTime(slot.end_at)} IST`
              : `Slot ${booking.slot_id}`}
          </dd>

          <dt className={styles.inspectorTerm}>Room</dt>
          <dd className={styles.inspectorVal}>
            {room ? `${room.code} (${room.name})` : `Room ${booking.room_id}`}
          </dd>

          <dt className={styles.inspectorTerm}>Examiners</dt>
          <dd className={styles.inspectorVal}>
            {fullExaminerNames(booking.examiner_ids, examiners)}
          </dd>

          <dt className={styles.inspectorTerm}>Guide</dt>
          <dd className={styles.inspectorVal}>
            {guide ? `${guide.name}. Not an examiner.` : 'Not an examiner.'}
          </dd>
        </dl>

        {booking.pinned ? (
          <p className={styles.topBarSub}>
            Pinned. Repairs and new runs leave it alone.
          </p>
        ) : null}

        {booking.frozen ? (
          <p className={styles.topBarSub}>
            Frozen. Starts within {Math.round(round.notice_minutes / 60)} hours; repairs never move it.
          </p>
        ) : null}

        {started ? (
          <p className={styles.topBarSub}>
            This viva has started, so it cannot move or be taken off.
          </p>
        ) : null}

        <div className={styles.rulesHead}>Rules checked</div>
        <ul className={styles.rulesList}>
          {rules.map((rule) => (
            <li key={rule.id} className={styles.ruleRow}>
              {rule.passed ? (
                <Check
                  size={14}
                  strokeWidth={1.5}
                  className={styles.rulePassIcon}
                  aria-label="Passed"
                />
              ) : (
                <OctagonAlert
                  size={14}
                  strokeWidth={1.5}
                  className={styles.ruleFailIcon}
                  aria-label="Conflict"
                />
              )}
              <span>
                <span>{rule.label}</span>
                {rule.detail ? (
                  <span className={styles.ruleDetail}>{rule.detail}</span>
                ) : null}
              </span>
            </li>
          ))}
        </ul>

        <div className={styles.inspectorActions}>
          {isDraft && !started ? (
            <>
              <Button
                variant="secondary"
                disabled={busy}
                onClick={() => onChangeExaminer(booking.student_id)}
              >
                Change examiner
              </Button>
              <Button
                variant="secondary"
                disabled={busy}
                onClick={() => onPlaceByHand(booking.student_id)}
              >
                Move to another slot
              </Button>
              <Button
                variant="danger"
                busy={busy}
                onClick={() => onTakeOff(booking.student_id)}
              >
                Take off timetable
              </Button>
            </>
          ) : null}

          <Button
            variant="quiet"
            onClick={() => onRecordWithdraw(booking.student_id)}
          >
            Record student withdrawal
          </Button>
        </div>
      </div>
    </aside>
  );
}
