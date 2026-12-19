'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import useSWR from 'swr';
import { SiteFooter } from '@/components/site/SiteFooter';
import { SiteHeader } from '@/components/site/SiteHeader';
import { Button, Chip, Empty, ErrorNote, Waiting, useToast } from '@/components/ui';
import { ApiError, api } from '@/lib/api/client';
import { apiKeys, useMe } from '@/lib/api/hooks';
import type { Round } from '@/lib/api/types';
import { formatIstDay } from '@/lib/time';
import { CreateRoundDialog } from './CreateRoundDialog';
import styles from './rounds.module.css';

function formatDayLabel(isoDate: string): string {
  return formatIstDay(`${isoDate}T12:00:00+05:30`);
}

function fetcher<T>(path: string): Promise<T> {
  return api<T>(path);
}

export function RoundsListView() {
  const router = useRouter();
  const toast = useToast();
  const { data: me } = useMe();
  const { data: rounds, error, isLoading, mutate } = useSWR<Array<Round>, Error>(
    apiKeys.rounds(),
    fetcher,
  );
  const [dialogOpen, setDialogOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);

  async function handleSignOut() {
    setSigningOut(true);
    try {
      await api<void>('/logout', { method: 'POST' });
      router.push('/');
      router.refresh();
    } catch {
      toast.push({ message: 'Could not sign out. Try again.', tone: 'correction' });
      setSigningOut(false);
    }
  }

  function handleCreated(round: Round) {
    setDialogOpen(false);
    toast.push({ message: `Created ${round.name}.` });
    void mutate();
    router.push(`/rounds/${round.id}`);
  }

  const isAuthError = error instanceof ApiError && error.status === 401;
  const canCreate = me?.is_coordinator === true;

  return (
    <div className={styles.shell}>
      <SiteHeader />

      <main className={styles.main}>
        <div className={styles.sheet}>
          <div className={styles.titleBand}>
            <div className={styles.titleGroup}>
              <h1 className={styles.title}>Rounds</h1>
              {rounds ? (
                <span className={styles.subtitle}>
                  {rounds.length} {rounds.length === 1 ? 'round' : 'rounds'} visible
                </span>
              ) : null}
            </div>
            <div className={styles.titleActions}>
              {canCreate ? (
                <Button variant="primary" onClick={() => setDialogOpen(true)}>
                  New round
                </Button>
              ) : null}
              {me?.is_coordinator || me?.demo_round_id ? (
                <Button
                  variant="secondary"
                  busy={signingOut}
                  onClick={() => {
                    void handleSignOut();
                  }}
                >
                  Sign out
                </Button>
              ) : null}
            </div>
          </div>

          {me && !me.is_coordinator && me.demo_round_id ? (
            <div className={styles.demoBanner}>
              <span>A demo has one round. Sign in as coordinator to create others.</span>
              <Link href="/sign-in" className={styles.roundLink}>
                Coordinator sign in
              </Link>
            </div>
          ) : null}

          {isLoading ? (
            <div className={styles.statePad}>
              <Waiting label="Loading rounds." />
            </div>
          ) : isAuthError ? (
            <Empty
              title="Sign in to view rounds"
              description="Open your coordinator account or start a demo round from the home page."
              actions={
                <>
                  <Link href="/sign-in" className={styles.roundLink}>
                    Coordinator sign in
                  </Link>
                  <Link href="/" className={styles.roundLink}>
                    Home
                  </Link>
                </>
              }
            />
          ) : error ? (
            <div className={styles.statePad}>
              <ErrorNote error={error} />
            </div>
          ) : !rounds || rounds.length === 0 ? (
            <Empty
              title="No rounds yet"
              description="Create a round with dates, daily hours and viva length to get started."
            />
          ) : (
            <div className={styles.tableWrap}>
              <table className={styles.table}>
                <thead>
                  <tr>
                    <th>Round</th>
                    <th>Dates</th>
                    <th className={styles.numeric}>Hours (IST)</th>
                    <th className={styles.numeric}>Viva length</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {rounds.map((round) => (
                    <tr
                      key={round.id}
                      onClick={() => {
                        router.push(`/rounds/${round.id}`);
                      }}
                    >
                      <td>
                        <div className={styles.roundNameCell}>
                          <Link
                            href={`/rounds/${round.id}`}
                            className={styles.roundLink}
                            onClick={(event) => {
                              event.stopPropagation();
                            }}
                          >
                            {round.name}
                          </Link>
                          {round.is_demo ? <Chip tone="neutral">Demo</Chip> : null}
                        </div>
                      </td>
                      <td className={styles.dateText}>
                        {formatDayLabel(round.first_day)}
                        {round.last_day !== round.first_day
                          ? ` to ${formatDayLabel(round.last_day)}`
                          : ''}
                      </td>
                      <td className={styles.numeric}>
                        {round.day_start.slice(0, 5)} to {round.day_end.slice(0, 5)}
                      </td>
                      <td className={styles.numeric}>{round.viva_minutes} min</td>
                      <td>
                        {round.live_timetable_id !== null ? (
                          <Chip tone="published">Published</Chip>
                        ) : (
                          <Chip tone="draft">Draft</Chip>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </main>

      <SiteFooter />

      <CreateRoundDialog
        open={dialogOpen}
        onClose={() => setDialogOpen(false)}
        onCreated={handleCreated}
      />
    </div>
  );
}
