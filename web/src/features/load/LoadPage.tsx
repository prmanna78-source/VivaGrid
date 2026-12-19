'use client';

import { useMemo, useState } from 'react';
import { PageTitle } from '@/components/app/PageTitle';
import { Empty, ErrorNote, Select, Waiting } from '@/components/ui';
import { ApiError } from '@/lib/api/client';
import {
  useExaminers,
  useRound,
  useTimetable,
  useTimetables,
} from '@/lib/api/hooks';
import type { TimetableSummary } from '@/lib/api/types';
import { formatIstDay, formatIstDayKey } from '@/lib/time';
import styles from './load.module.css';

type SortKey = 'name' | 'total' | 'days';

function toError(error: unknown): ApiError {
  if (error instanceof ApiError) {
    return error;
  }
  return new ApiError(0, 'ERROR', error instanceof Error ? error.message : 'Something went wrong.');
}

function timetableOptionLabel(item: TimetableSummary): string {
  if (item.is_live) {
    return `Timetable ${item.number}, live`;
  }
  if (item.status === 'published') {
    return `Timetable ${item.number}, published`;
  }
  return `Timetable ${item.number}, draft`;
}

export function LoadPage({ roundId }: { roundId: string }) {
  const roundQuery = useRound(roundId);
  const examinersQuery = useExaminers(roundId);
  const timetablesQuery = useTimetables(roundId);

  const timetables = useMemo(() => timetablesQuery.data ?? [], [timetablesQuery.data]);
  const [chosenNumber, setChosenNumber] = useState<number | null>(null);
  const [sortKey, setSortKey] = useState<SortKey>('total');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');

  const selectedNumber = useMemo(() => {
    if (timetables.length === 0) {
      return null;
    }
    if (chosenNumber !== null && timetables.some((t) => t.number === chosenNumber)) {
      return chosenNumber;
    }
    const live = timetables.find((t) => t.is_live);
    return live ? live.number : timetables[0].number;
  }, [timetables, chosenNumber]);

  const timetableQuery = useTimetable(roundId, selectedNumber);

  const round = roundQuery.data;
  const examiners = useMemo(
    () => (examinersQuery.data ?? []).filter((e) => e.active),
    [examinersQuery.data],
  );
  const timetable = timetableQuery.data;

  const days = useMemo(() => {
    const map = new Map<string, string>();
    for (const slot of round?.slots ?? []) {
      const key = formatIstDayKey(slot.start_at);
      if (!map.has(key)) {
        map.set(key, formatIstDay(slot.start_at));
      }
    }
    return Array.from(map.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([key, label]) => ({ key, label }));
  }, [round?.slots]);

  const slotDayKey = useMemo(() => {
    const map = new Map<number, string>();
    for (const slot of round?.slots ?? []) {
      map.set(slot.id, formatIstDayKey(slot.start_at));
    }
    return map;
  }, [round?.slots]);

  const rows = useMemo(() => {
    const byExaminer = new Map<number, Map<string, number>>();
    for (const booking of timetable?.bookings ?? []) {
      const dayKey = slotDayKey.get(booking.slot_id);
      if (!dayKey) {
        continue;
      }
      for (const examinerId of booking.examiner_ids) {
        let dayCounts = byExaminer.get(examinerId);
        if (!dayCounts) {
          dayCounts = new Map<string, number>();
          byExaminer.set(examinerId, dayCounts);
        }
        dayCounts.set(dayKey, (dayCounts.get(dayKey) ?? 0) + 1);
      }
    }

    const baseRows = examiners.map((examiner) => {
      const dayCounts = byExaminer.get(examiner.id) ?? new Map<string, number>();
      let total = 0;
      let daysUsed = 0;
      for (const count of dayCounts.values()) {
        total += count;
        if (count > 0) {
          daysUsed += 1;
        }
      }
      const limit = examiner.daily_limit ?? round?.daily_limit ?? 0;
      return {
        examiner,
        dayCounts,
        total,
        daysUsed,
        limit,
      };
    });

    const factor = sortDir === 'asc' ? 1 : -1;
    return baseRows.sort((a, b) => {
      if (sortKey === 'name') {
        return a.examiner.name.localeCompare(b.examiner.name) * factor;
      }
      if (sortKey === 'days') {
        const diff = (a.daysUsed - b.daysUsed) * factor;
        return diff !== 0 ? diff : a.examiner.name.localeCompare(b.examiner.name);
      }
      const diff = (a.total - b.total) * factor;
      return diff !== 0 ? diff : a.examiner.name.localeCompare(b.examiner.name);
    });
  }, [examiners, timetable?.bookings, slotDayKey, round?.daily_limit, sortKey, sortDir]);

  const maxTotal = useMemo(
    () => rows.reduce((max, row) => Math.max(max, row.total), 0),
    [rows],
  );

  function toggleSort(next: SortKey) {
    if (sortKey === next) {
      setSortDir((current) => (current === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortKey(next);
      setSortDir(next === 'name' ? 'asc' : 'desc');
    }
  }

  function sortIndicator(key: SortKey) {
    if (sortKey !== key) {
      return '';
    }
    return sortDir === 'asc' ? ' ↑' : ' ↓';
  }

  const loading = roundQuery.isLoading || examinersQuery.isLoading || timetablesQuery.isLoading;
  const loadError: unknown = roundQuery.error ?? examinersQuery.error ?? timetablesQuery.error;

  return (
    <>
      <PageTitle
        title="Load"
        subtitle={
          timetable
            ? `Timetable ${timetable.number}, ${examiners.length} active examiner${examiners.length === 1 ? '' : 's'}`
            : undefined
        }
      />

      <div className={styles.content}>
        {loading ? <Waiting label="Loading examiner load." /> : null}
        {loadError ? <ErrorNote error={toError(loadError)} /> : null}

        {!loading && !loadError && timetables.length === 0 ? (
          <Empty
            title="No timetables yet"
            description="Generate a timetable first to see how many vivas each examiner has per day."
          />
        ) : null}

        {!loading && timetables.length > 0 ? (
          <>
            <div className={styles.toolbar}>
              <div className={styles.selectField}>
                <Select
                  label="Timetable"
                  value={selectedNumber !== null ? String(selectedNumber) : ''}
                  onChange={(event) => {
                    const parsed = Number.parseInt(event.target.value, 10);
                    if (Number.isFinite(parsed)) {
                      setChosenNumber(parsed);
                    }
                  }}
                >
                  {timetables.map((item) => (
                    <option key={item.number} value={item.number}>
                      {timetableOptionLabel(item)}
                    </option>
                  ))}
                </Select>
              </div>
              {round ? (
                <span className={styles.subtle}>
                  Default daily limit: {round.daily_limit} vivas per examiner
                </span>
              ) : null}
            </div>

            {timetableQuery.isLoading ? <Waiting label="Loading timetable bookings." /> : null}
            {timetableQuery.error ? <ErrorNote error={toError(timetableQuery.error)} /> : null}

            {timetable ? (
              <>
                <div className={styles.metricsRow}>
                  <div className={styles.metricCell}>
                    <span className={styles.metricValue}>{examiners.length}</span>
                    <span className={styles.metricLabel}>Active examiners</span>
                  </div>
                  <div className={styles.metricCell}>
                    <span className={styles.metricValue}>{timetable.metrics.scheduled * 2}</span>
                    <span className={styles.metricLabel}>Examiner seats</span>
                  </div>
                  <div className={styles.metricCell}>
                    <span className={styles.metricValue}>{timetable.metrics.load_spread}</span>
                    <span className={styles.metricLabel}>Load spread</span>
                  </div>
                  <div className={styles.metricCell}>
                    <span className={styles.metricValue}>{timetable.metrics.examiner_days}</span>
                    <span className={styles.metricLabel}>Examiner days</span>
                  </div>
                </div>

                {rows.length === 0 ? (
                  <Empty
                    title="No active examiners"
                    description="Add examiners on the People page to see their workload."
                  />
                ) : (
                  <div className={styles.tableWrap}>
                    <table className={styles.table}>
                      <thead>
                        <tr>
                          <th scope="col">
                            <button
                              type="button"
                              className={styles.sortButton}
                              onClick={() => toggleSort('name')}
                            >
                              Examiner{sortIndicator('name')}
                            </button>
                          </th>
                          <th scope="col">Subjects</th>
                          <th scope="col" className={styles.numCol}>
                            Limit
                          </th>
                          {days.map((day) => (
                            <th key={day.key} scope="col" className={styles.numCol}>
                              {day.label}
                            </th>
                          ))}
                          <th scope="col" className={styles.numCol}>
                            <button
                              type="button"
                              className={styles.sortButton}
                              onClick={() => toggleSort('days')}
                            >
                              Days{sortIndicator('days')}
                            </button>
                          </th>
                          <th scope="col" className={styles.numCol}>
                            <button
                              type="button"
                              className={styles.sortButton}
                              onClick={() => toggleSort('total')}
                            >
                              Total{sortIndicator('total')}
                            </button>
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {rows.map((row) => (
                          <tr key={row.examiner.id}>
                            <td>
                              <div className={styles.personMeta}>
                                <span>{row.examiner.name}</span>
                                <span className={[styles.subtle, styles.mono].join(' ')}>
                                  {row.examiner.code}
                                </span>
                              </div>
                            </td>
                            <td className={styles.subtle}>
                              {row.examiner.subjects.length > 0
                                ? row.examiner.subjects.join(', ')
                                : 'None'}
                            </td>
                            <td className={styles.numCol}>{row.limit}</td>
                            {days.map((day) => {
                              const count = row.dayCounts.get(day.key) ?? 0;
                              const isOver = row.limit > 0 && count > row.limit;
                              return (
                                <td
                                  key={day.key}
                                  className={[
                                    styles.numCol,
                                    count === 0 ? styles.zeroCell : '',
                                    isOver ? styles.overLimit : '',
                                  ]
                                    .filter(Boolean)
                                    .join(' ')}
                                  title={
                                    isOver
                                      ? `${count} vivas exceeds the daily limit of ${row.limit}`
                                      : undefined
                                  }
                                >
                                  {count === 0 ? '0' : isOver ? `${count} (over)` : count}
                                </td>
                              );
                            })}
                            <td className={styles.numCol}>{row.daysUsed}</td>
                            <td className={styles.numCol}>
                              <div className={styles.totalCell}>
                                <div className={styles.barTrack} aria-hidden="true">
                                  <div
                                    className={styles.barFill}
                                    style={{
                                      width:
                                        maxTotal > 0
                                          ? `${Math.round((row.total / maxTotal) * 100)}%`
                                          : '0%',
                                    }}
                                  />
                                </div>
                                <span className={styles.totalValue}>{row.total}</span>
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </>
            ) : null}
          </>
        ) : null}
      </div>
    </>
  );
}
