'use client';

import { useRouter, useSearchParams } from 'next/navigation';
import { useMemo } from 'react';
import useSWR from 'swr';
import { PageTitle } from '@/components/app/PageTitle';
import {
  Button,
  Chip,
  Empty,
  ErrorNote,
  Select,
  Waiting,
} from '@/components/ui';
import { ApiError, api } from '@/lib/api/client';
import {
  apiKeys,
  useExaminers,
  useRooms,
  useRound,
  useStudents,
  useTimetables,
} from '@/lib/api/hooks';
import type { Booking, Compare, TimetableSummary } from '@/lib/api/types';
import { formatIstDateTime } from '@/lib/time';
import { moveKindLabels } from '@/features/timetable/helpers';
import styles from './compare.module.css';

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

function parseParam(value: string | null): number | null {
  if (!value) {
    return null;
  }
  const parsed = Number.parseInt(value, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
}

export function ComparePage({ roundId }: { roundId: string }) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const roundQuery = useRound(roundId);
  const timetablesQuery = useTimetables(roundId);
  const studentsQuery = useStudents(roundId);
  const examinersQuery = useExaminers(roundId);
  const roomsQuery = useRooms(roundId);

  const timetables = useMemo(() => timetablesQuery.data ?? [], [timetablesQuery.data]);
  const paramA = parseParam(searchParams.get('a'));
  const paramB = parseParam(searchParams.get('b'));

  const selectedA = useMemo(() => {
    if (timetables.length < 2) {
      return null;
    }
    if (paramA !== null && timetables.some((t) => t.number === paramA)) {
      return paramA;
    }
    const live = timetables.find((t) => t.is_live);
    return live ? live.number : timetables[1].number;
  }, [timetables, paramA]);

  const selectedB = useMemo(() => {
    if (timetables.length < 2) {
      return null;
    }
    if (paramB !== null && timetables.some((t) => t.number === paramB)) {
      return paramB;
    }
    const fallback = timetables.find((t) => t.number !== selectedA);
    return fallback ? fallback.number : timetables[0].number;
  }, [timetables, paramB, selectedA]);

  const compareKey =
    selectedA !== null && selectedB !== null && selectedA !== selectedB
      ? apiKeys.compare(roundId, selectedA, selectedB)
      : null;

  const compareQuery = useSWR<Compare>(compareKey, (path: string) => api<Compare>(path));

  const studentMap = useMemo(
    () => new Map((studentsQuery.data ?? []).map((s) => [s.id, s])),
    [studentsQuery.data],
  );
  const examinerMap = useMemo(
    () => new Map((examinersQuery.data ?? []).map((e) => [e.id, e])),
    [examinersQuery.data],
  );
  const roomMap = useMemo(
    () => new Map((roomsQuery.data ?? []).map((r) => [r.id, r])),
    [roomsQuery.data],
  );
  const slotMap = useMemo(
    () => new Map((roundQuery.data?.slots ?? []).map((s) => [s.id, s])),
    [roundQuery.data],
  );

  function updatePair(nextA: number, nextB: number) {
    router.replace(`/rounds/${roundId}/compare?a=${nextA}&b=${nextB}`, { scroll: false });
  }

  function renderBooking(booking: Booking | null) {
    if (!booking) {
      return <span className={styles.subtle}>Not scheduled</span>;
    }
    const slot = slotMap.get(booking.slot_id);
    const room = roomMap.get(booking.room_id);
    const examiners = booking.examiner_ids
      .map((eid) => examinerMap.get(eid)?.name ?? `Examiner ${eid}`)
      .join(' and ');

    return (
      <div className={styles.bookingLines}>
        <span className={styles.mono}>
          {slot ? formatIstDateTime(slot.start_at) : `Slot ${booking.slot_id}`}
        </span>
        <span className={styles.subtle}>
          {room ? room.name : `Room ${booking.room_id}`} · {examiners}
        </span>
      </div>
    );
  }

  const loading =
    roundQuery.isLoading ||
    timetablesQuery.isLoading ||
    studentsQuery.isLoading ||
    examinersQuery.isLoading ||
    roomsQuery.isLoading;
  const loadError: unknown =
    roundQuery.error ??
    timetablesQuery.error ??
    studentsQuery.error ??
    examinersQuery.error ??
    roomsQuery.error;
  const compare = compareQuery.data;

  const metricRows = compare
    ? [
        {
          label: 'Scheduled',
          a: String(compare.a_metrics.scheduled),
          b: String(compare.b_metrics.scheduled),
          diff: compare.a_metrics.scheduled !== compare.b_metrics.scheduled,
        },
        {
          label: 'Unscheduled',
          a: String(compare.a_metrics.unscheduled),
          b: String(compare.b_metrics.unscheduled),
          diff: compare.a_metrics.unscheduled !== compare.b_metrics.unscheduled,
        },
        {
          label: 'Load spread',
          a: String(compare.a_metrics.load_spread),
          b: String(compare.b_metrics.load_spread),
          diff: compare.a_metrics.load_spread !== compare.b_metrics.load_spread,
        },
        {
          label: 'Examiner days',
          a: String(compare.a_metrics.examiner_days),
          b: String(compare.b_metrics.examiner_days),
          diff: compare.a_metrics.examiner_days !== compare.b_metrics.examiner_days,
        },
        {
          label: 'Last day',
          a: compare.a_metrics.last_day ?? 'None',
          b: compare.b_metrics.last_day ?? 'None',
          diff: compare.a_metrics.last_day !== compare.b_metrics.last_day,
        },
      ]
    : [];

  return (
    <>
      <PageTitle
        title="Compare"
        subtitle={
          compare
            ? `${compare.changes.length} booking${compare.changes.length === 1 ? '' : 's'} differ between Timetable ${compare.a} and Timetable ${compare.b}`
            : undefined
        }
      />

      <div className={styles.content}>
        {loading ? <Waiting label="Loading timetables." /> : null}
        {loadError ? <ErrorNote error={toError(loadError)} /> : null}

        {!loading && !loadError && timetables.length < 2 ? (
          <Empty
            title="Need at least two timetables to compare"
            description="Generate or repair a timetable first. You need two saved timetables to compare."
            actions={
              <Button variant="primary" onClick={() => router.push(`/rounds/${roundId}`)}>
                Go to Timetable
              </Button>
            }
          />
        ) : null}

        {!loading && timetables.length >= 2 ? (
          <>
            <div className={styles.controls}>
              <div className={styles.selectField}>
                <Select
                  label="Before"
                  value={selectedA !== null ? String(selectedA) : ''}
                  onChange={(event) => {
                    const nextA = Number.parseInt(event.target.value, 10);
                    if (selectedB !== null && Number.isFinite(nextA)) {
                      updatePair(nextA, selectedB);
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
              <div className={styles.selectField}>
                <Select
                  label="After"
                  value={selectedB !== null ? String(selectedB) : ''}
                  onChange={(event) => {
                    const nextB = Number.parseInt(event.target.value, 10);
                    if (selectedA !== null && Number.isFinite(nextB)) {
                      updatePair(selectedA, nextB);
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
              <Button
                variant="secondary"
                disabled={selectedA === null || selectedB === null || selectedA === selectedB}
                onClick={() => {
                  if (selectedA !== null && selectedB !== null) {
                    updatePair(selectedB, selectedA);
                  }
                }}
              >
                Swap
              </Button>
            </div>

            {selectedA !== null && selectedB !== null && selectedA === selectedB ? (
              <Empty
                title="Choose two different timetables"
                description="Choose a different timetable for Before or After to see the changes."
              />
            ) : null}

            {compareQuery.isLoading ? <Waiting label="Comparing timetables." /> : null}
            {compareQuery.error ? <ErrorNote error={toError(compareQuery.error)} /> : null}

            {compare ? (
              <>
                <div className={styles.metricsWrap}>
                  <table className={styles.metricsTable}>
                    <thead>
                      <tr>
                        <th scope="col">Measure</th>
                        <th scope="col" className={styles.numCol}>
                          Timetable {compare.a}
                        </th>
                        <th scope="col" className={styles.numCol}>
                          Timetable {compare.b}
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {metricRows.map((row) => (
                        <tr key={row.label}>
                          <td>{row.label}</td>
                          <td className={styles.numCol}>{row.a}</td>
                          <td
                            className={[styles.numCol, row.diff ? styles.diffChanged : '']
                              .filter(Boolean)
                              .join(' ')}
                          >
                            {row.b}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <section className={styles.section} aria-labelledby="changes-heading">
                  <div className={styles.sectionHead}>
                    <h2 id="changes-heading" className={styles.sectionTitle}>
                      Changed bookings
                    </h2>
                    <span className={styles.sectionNote}>
                      {compare.changes.length === 0
                        ? 'Every booking is identical.'
                        : `${compare.changes.length} student${compare.changes.length === 1 ? '' : 's'} changed`}
                    </span>
                  </div>

                  {compare.changes.length === 0 ? (
                    <Empty
                      title="No differences"
                      description={`Timetable ${compare.a} and Timetable ${compare.b} have the same bookings.`}
                    />
                  ) : (
                    <div className={styles.tableWrap}>
                      <table className={styles.table}>
                        <thead>
                          <tr>
                            <th scope="col">Student</th>
                            <th scope="col">What changed</th>
                            <th scope="col">Before, Timetable {compare.a}</th>
                            <th scope="col">After, Timetable {compare.b}</th>
                          </tr>
                        </thead>
                        <tbody>
                          {compare.changes.map((change) => {
                            const student = studentMap.get(change.student_id);
                            return (
                              <tr key={change.student_id}>
                                <td>
                                  <div className={styles.bookingLines}>
                                    <span>{student?.name ?? `Student ${change.student_id}`}</span>
                                    {student ? (
                                      <span className={[styles.subtle, styles.mono].join(' ')}>
                                        {student.code}
                                      </span>
                                    ) : null}
                                  </div>
                                </td>
                                <td>
                                  <div className={styles.kindList}>
                                    {moveKindLabels(change).map((kind) => (
                                      <Chip key={kind} tone="marked">
                                        {kind}
                                      </Chip>
                                    ))}
                                  </div>
                                </td>
                                <td>{renderBooking(change.before)}</td>
                                <td className={styles.afterCell}>{renderBooking(change.after)}</td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  )}
                </section>
              </>
            ) : null}
          </>
        ) : null}
      </div>
    </>
  );
}
