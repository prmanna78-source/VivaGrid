'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { PageTitle } from '@/components/app/PageTitle';
import {
  Button,
  Chip,
  Dialog,
  Empty,
  ErrorNote,
  Waiting,
  useToast,
} from '@/components/ui';
import { ApiError, api } from '@/lib/api/client';
import { useRound, useTimetables } from '@/lib/api/hooks';
import type { Timetable, TimetableSummary } from '@/lib/api/types';
import { formatIstDateTime } from '@/lib/time';
import styles from './history.module.css';

const GOAL_LABELS: Record<string, string> = {
  fairest: 'Fairest load',
  fewest_days: 'Fewest examiner days',
  earliest_finish: 'Earliest finish',
};

function toError(error: unknown): ApiError {
  if (error instanceof ApiError) {
    return error;
  }
  return new ApiError(0, 'ERROR', error instanceof Error ? error.message : 'Something went wrong.');
}

function goalLabel(goal: string | null): string {
  if (!goal) {
    return 'None';
  }
  return GOAL_LABELS[goal] ?? goal;
}

export function HistoryPage({ roundId }: { roundId: string }) {
  const router = useRouter();
  const { push } = useToast();
  const roundQuery = useRound(roundId);
  const timetablesQuery = useTimetables(roundId);

  const [actionError, setActionError] = useState<ApiError | null>(null);
  const [restoreTarget, setRestoreTarget] = useState<TimetableSummary | null>(null);
  const [restoring, setRestoring] = useState(false);
  const [deletingNumber, setDeletingNumber] = useState<number | null>(null);

  const timetables = timetablesQuery.data ?? [];
  const live = timetables.find((item) => item.is_live) ?? null;

  async function handleRestore() {
    if (!restoreTarget) {
      return;
    }
    setActionError(null);
    setRestoring(true);
    try {
      const created = await api<Timetable>(
        `/rounds/${roundId}/timetables/${restoreTarget.number}/undo-to`,
        { method: 'POST' },
      );
      setRestoreTarget(null);
      await Promise.all([timetablesQuery.mutate(), roundQuery.mutate()]);
      push({
        message: `Restored Timetable ${restoreTarget.number} as draft Timetable ${created.number}.`,
      });
      router.push(`/rounds/${roundId}`);
    } catch (error) {
      setActionError(toError(error));
      setRestoreTarget(null);
    } finally {
      setRestoring(false);
    }
  }

  async function handleDeleteDraft(number: number) {
    setActionError(null);
    setDeletingNumber(number);
    try {
      await api<void>(`/rounds/${roundId}/timetables/${number}`, {
        method: 'DELETE',
      });
      await timetablesQuery.mutate();
      push({ message: `Discarded draft Timetable ${number}.` });
    } catch (error) {
      setActionError(toError(error));
    } finally {
      setDeletingNumber(null);
    }
  }

  const loading = timetablesQuery.isLoading || roundQuery.isLoading;
  const loadError: unknown = timetablesQuery.error ?? roundQuery.error;

  return (
    <>
      <PageTitle
        title="History"
        subtitle={
          timetables.length > 0
            ? `${timetables.length} timetable${timetables.length === 1 ? '' : 's'}${live ? `, Timetable ${live.number} is live` : ''}`
            : undefined
        }
      />

      <div className={styles.content}>
        {loading ? <Waiting label="Loading timetable history." /> : null}
        {loadError ? <ErrorNote error={toError(loadError)} /> : null}
        <ErrorNote error={actionError} />

        {!loading && !loadError && timetables.length === 0 ? (
          <Empty
            title="No timetables yet"
            description="Generate a timetable from the main Timetable page to see its history here."
            actions={
              <Link className={styles.linkAction} href={`/rounds/${roundId}`}>
                Go to timetable
              </Link>
            }
          />
        ) : null}

        {!loading && timetables.length > 0 ? (
          <div className={styles.tableWrap}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th scope="col">Timetable</th>
                  <th scope="col">Status</th>
                  <th scope="col">Goal</th>
                  <th scope="col">Saved</th>
                  <th scope="col" className={styles.numCol}>
                    Scheduled
                  </th>
                  <th scope="col" className={styles.numCol}>
                    Unscheduled
                  </th>
                  <th scope="col" className={styles.numCol}>
                    Spread
                  </th>
                  <th scope="col" className={styles.numCol}>
                    Moved
                  </th>
                  <th scope="col" className={styles.actionCol}>
                    Actions
                  </th>
                </tr>
              </thead>
              <tbody>
                {timetables.map((item) => {
                  const canRestore = item.status === 'published' && !item.is_live;
                  const compareAgainst = live && live.number !== item.number ? live.number : null;

                  return (
                    <tr
                      key={item.number}
                      className={item.is_live ? styles.liveRow : undefined}
                    >
                      <td className={styles.mono}>Timetable {item.number}</td>
                      <td>
                        <div className={styles.statusCell}>
                          {item.is_live ? (
                            <Chip tone="published">Live</Chip>
                          ) : item.status === 'published' ? (
                            <Chip tone="neutral">Published</Chip>
                          ) : (
                            <Chip tone="draft">Draft</Chip>
                          )}
                        </div>
                      </td>
                      <td>{goalLabel(item.goal)}</td>
                      <td className={styles.mono}>
                        {formatIstDateTime(item.published_at ?? item.created_at)}
                      </td>
                      <td className={styles.numCol}>{item.metrics.scheduled}</td>
                      <td className={styles.numCol}>{item.metrics.unscheduled}</td>
                      <td className={styles.numCol}>{item.metrics.load_spread}</td>
                      <td className={styles.numCol}>{item.metrics.moved}</td>
                      <td className={styles.actionCol}>
                        <div className={styles.actionsCell}>
                          {compareAgainst !== null ? (
                            <Link
                              className={styles.linkAction}
                              href={`/rounds/${roundId}/compare?a=${compareAgainst}&b=${item.number}`}
                            >
                              Compare with Timetable {compareAgainst}
                            </Link>
                          ) : null}
                          {canRestore ? (
                            <Button
                              variant="secondary"
                              size="compact"
                              onClick={() => setRestoreTarget(item)}
                            >
                              Restore as draft
                            </Button>
                          ) : null}
                          {item.status === 'draft' ? (
                            <Button
                              variant="quiet"
                              size="compact"
                              busy={deletingNumber === item.number}
                              disabled={deletingNumber !== null}
                              onClick={() => {
                                void handleDeleteDraft(item.number);
                              }}
                            >
                              Discard
                            </Button>
                          ) : null}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : null}
      </div>

      <Dialog
        open={restoreTarget !== null}
        onClose={() => {
          if (!restoring) {
            setRestoreTarget(null);
          }
        }}
        title={restoreTarget ? `Restore Timetable ${restoreTarget.number} as a draft` : 'Restore timetable'}
        footer={
          <>
            <Button
              variant="secondary"
              disabled={restoring}
              onClick={() => setRestoreTarget(null)}
            >
              Cancel
            </Button>
            <Button
              variant="primary"
              busy={restoring}
              onClick={() => {
                void handleRestore();
              }}
            >
              Restore as draft
            </Button>
          </>
        }
      >
        <p className={styles.dialogCopy}>
          This creates a new draft from Timetable {restoreTarget?.number} without changing what is live. Vivas that have already started stay as they are in the live timetable.
        </p>
      </Dialog>
    </>
  );
}
