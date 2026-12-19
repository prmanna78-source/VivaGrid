'use client';

import { useState } from 'react';
import { Button } from '@/components/ui';
import type { Student, Unscheduled } from '@/lib/api/types';
import { extractNearMissSlotIds } from './helpers';
import styles from './timetable.module.css';

export interface UnscheduledMarginProps {
  unscheduled: ReadonlyArray<Unscheduled>;
  students: ReadonlyMap<number, Student>;
  isDraft: boolean;
  nearMissStudentId: number | null;
  placingStudentId: number | null;
  placingLoading: boolean;
  drawerOpen: boolean;
  onToggleNearMiss: (item: Unscheduled) => void;
  onPlaceByHand: (studentId: number) => void;
}

function formatFactValue(value: unknown): string {
  if (Array.isArray(value)) {return value.join(', ');}
  if (typeof value === 'object' && value !== null) {return JSON.stringify(value);}
  return String(value);
}

export function UnscheduledMargin({
  unscheduled,
  students,
  isDraft,
  nearMissStudentId,
  placingStudentId,
  placingLoading,
  drawerOpen,
  onToggleNearMiss,
  onPlaceByHand,
}: UnscheduledMarginProps) {
  const [openFacts, setOpenFacts] = useState<Record<number, boolean>>({});

  const panelClasses = [
    styles.marginPanel,
    unscheduled.length > 0 ? styles.marginPanelAlert : '',
    drawerOpen ? styles.marginPanelOpen : '',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <aside className={panelClasses} aria-label="Unscheduled students">
      <div className={styles.marginHead}>
        <h2 className={styles.marginTitle}>
          Unscheduled ({unscheduled.length})
        </h2>
      </div>

      <div className={styles.marginBody}>
        {unscheduled.length === 0 ? (
          <p className={styles.topBarSub}>Everyone is placed.</p>
        ) : (
          unscheduled.map((item) => {
            const student = students.get(item.student_id);
            const showFacts = Boolean(openFacts[item.student_id]);
            const factEntries = Object.entries(item.facts);
            const isNearMiss = nearMissStudentId === item.student_id;
            const hasNearMiss = extractNearMissSlotIds(item).size > 0;
            const isPlacing = placingStudentId === item.student_id;

            return (
              <div key={item.student_id} className={styles.unscheduledItem}>
                <div className={styles.unscheduledStudent}>
                  <span className={styles.bookingCode}>
                    {student?.code ?? `#${item.student_id}`}
                  </span>
                  <span>{student?.name ?? 'Unknown student'}</span>
                </div>

                <p className={styles.unscheduledReason}>{item.message}</p>

                <div className={styles.unscheduledActions}>
                  <Button
                    variant="quiet"
                    size="compact"
                    aria-expanded={showFacts}
                    onClick={() =>
                      setOpenFacts((prev) => ({
                        ...prev,
                        [item.student_id]: !prev[item.student_id],
                      }))
                    }
                  >
                    Facts
                  </Button>
                  {hasNearMiss ? (
                    <Button
                      variant={isNearMiss ? 'primary' : 'quiet'}
                      size="compact"
                      onClick={() => onToggleNearMiss(item)}
                    >
                      Show near misses
                    </Button>
                  ) : null}
                  <Button
                    variant={isPlacing ? 'primary' : 'secondary'}
                    size="compact"
                    disabled={!isDraft}
                    busy={isPlacing && placingLoading}
                    title={
                      isDraft
                        ? undefined
                        : 'Place by hand works on a draft timetable.'
                    }
                    onClick={() => onPlaceByHand(item.student_id)}
                  >
                    Place by hand
                  </Button>
                </div>

                {showFacts ? (
                  <div className={styles.factsBox}>
                    <span className={styles.factsCode}>{item.code}</span>
                    {factEntries.length === 0 ? (
                      <span>No extra facts recorded.</span>
                    ) : (
                      factEntries.map(([key, value]) => (
                        <span key={key}>
                          {key}: {formatFactValue(value)}
                        </span>
                      ))
                    )}
                  </div>
                ) : null}
              </div>
            );
          })
        )}
      </div>
    </aside>
  );
}
