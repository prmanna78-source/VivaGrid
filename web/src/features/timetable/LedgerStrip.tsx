import { formatIstDay } from '@/lib/time';
import type { Timetable } from '@/lib/api/types';
import { formatLoadSummary, formatSolveSeconds } from './helpers';
import styles from './timetable.module.css';

export interface LedgerStripProps {
  timetable: Timetable;
  totalStudents: number;
}

export function LedgerStrip({ timetable, totalStudents }: LedgerStripProps) {
  const { metrics } = timetable;
  const conflictCount = timetable.conflicts.length;
  const resultLabel = metrics.proven_best ? 'Proven best' : 'Best found in time';
  const lastDayLabel = metrics.last_day ? formatIstDay(metrics.last_day) : 'None';

  return (
    <div className={styles.ledger} aria-label="Timetable ledger">
      <div className={styles.ledgerCell}>
        <span className={styles.ledgerLabel}>Scheduled</span>
        <span className={styles.ledgerValue}>
          {metrics.scheduled} of {totalStudents}
        </span>
        {timetable.copied_from !== null ? (
          <span className={styles.ledgerSub}>
            Moved from Timetable {timetable.copied_from}: {metrics.moved}
          </span>
        ) : null}
      </div>

      <div className={styles.ledgerCell}>
        <span className={styles.ledgerLabel}>Unscheduled</span>
        <span
          className={[
            styles.ledgerValue,
            metrics.unscheduled > 0 ? styles.ledgerValueCorrection : '',
          ]
            .filter(Boolean)
            .join(' ')}
        >
          {metrics.unscheduled}
        </span>
      </div>

      <div className={styles.ledgerCell}>
        <span className={styles.ledgerLabel}>Conflicts</span>
        <span
          className={[
            styles.ledgerValue,
            conflictCount > 0 ? styles.ledgerValueCorrection : '',
          ]
            .filter(Boolean)
            .join(' ')}
        >
          {conflictCount}
        </span>
        {conflictCount === 0 ? (
          <span className={styles.ledgerSub}>Checked after every change.</span>
        ) : null}
      </div>

      <div className={styles.ledgerCell}>
        <span className={styles.ledgerLabel}>Examiner load</span>
        <span className={styles.ledgerValue}>{formatLoadSummary(metrics)}</span>
      </div>

      <div className={styles.ledgerCell}>
        <span className={styles.ledgerLabel}>Examiner days</span>
        <span className={styles.ledgerValue}>{metrics.examiner_days}</span>
      </div>

      <div className={styles.ledgerCell}>
        <span className={styles.ledgerLabel}>Last day</span>
        <span className={styles.ledgerValue}>{lastDayLabel}</span>
      </div>

      <div className={styles.ledgerCell}>
        <span className={styles.ledgerLabel}>Result</span>
        <span className={styles.ledgerValue}>{resultLabel}</span>
        <span className={styles.ledgerSub}>
          solved in {formatSolveSeconds(metrics.solve_ms)}
        </span>
      </div>
    </div>
  );
}
