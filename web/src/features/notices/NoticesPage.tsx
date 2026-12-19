'use client';

import { useState } from 'react';
import { PageTitle } from '@/components/app/PageTitle';
import {
  Button,
  Chip,
  Empty,
  ErrorNote,
  Waiting,
  useToast,
} from '@/components/ui';
import { ApiError, api } from '@/lib/api/client';
import { useEmails, useRequests, useRound } from '@/lib/api/hooks';
import type { InvitationsResult, RoundRequest, SendResult } from '@/lib/api/types';
import { formatIstDateTime } from '@/lib/time';
import styles from './notices.module.css';

interface SendProgress {
  active: boolean;
  sent: number;
  failed: number;
  left: number;
  total: number;
  batches: number;
  stopped: string | null;
}

const REQUEST_STATUS_LABELS: Record<string, { label: string; tone: 'correction' | 'neutral' | 'published' }> = {
  open: { label: 'Open', tone: 'correction' },
  declined: { label: 'Declined', tone: 'neutral' },
  closed: { label: 'Resolved', tone: 'published' },
};

function toError(error: unknown): ApiError {
  if (error instanceof ApiError) {
    return error;
  }
  return new ApiError(0, 'ERROR', error instanceof Error ? error.message : 'Something went wrong.');
}

function requestTone(status: string) {
  return REQUEST_STATUS_LABELS[status] ?? { label: status, tone: 'neutral' as const };
}

export function NoticesPage({ roundId }: { roundId: string }) {
  const { push } = useToast();
  const roundQuery = useRound(roundId);
  const emailsQuery = useEmails(roundId);
  const requestsQuery = useRequests(roundId);

  const [inviting, setInviting] = useState(false);
  const [sending, setSending] = useState(false);
  const [decliningId, setDecliningId] = useState<number | null>(null);
  const [emailError, setEmailError] = useState<ApiError | null>(null);
  const [requestError, setRequestError] = useState<ApiError | null>(null);
  const [emailNotSetUp, setEmailNotSetUp] = useState(false);
  const [progress, setProgress] = useState<SendProgress | null>(null);

  const round = roundQuery.data;
  const emails = emailsQuery.data;
  const requests = requestsQuery.data ?? [];
  const openCount = requests.filter((req) => req.status === 'open').length;

  async function handleCreateInvitations() {
    setEmailError(null);
    setEmailNotSetUp(false);
    setInviting(true);
    try {
      const result = await api<InvitationsResult>(`/rounds/${roundId}/invitations`, {
        method: 'POST',
      });
      await emailsQuery.mutate();
      push({
        message:
          result.created === 0
            ? 'Everyone with an email already has an invitation.'
            : `Queued ${result.created} invitation${result.created === 1 ? '' : 's'}.`,
      });
    } catch (error) {
      const apiErr = toError(error);
      if (apiErr.code === 'EMAIL_NOT_SET_UP') {
        setEmailNotSetUp(true);
      } else {
        setEmailError(apiErr);
      }
    } finally {
      setInviting(false);
    }
  }

  async function runSendLoop(retryFailed: boolean) {
    if (!emails) {
      return;
    }
    setEmailError(null);
    setEmailNotSetUp(false);
    setSending(true);

    const startingTotal = Math.max(
      retryFailed ? emails.waiting + emails.failed.length : emails.waiting,
      1,
    );
    let sent = 0;
    let failed = 0;
    let left = retryFailed ? emails.waiting + emails.failed.length : emails.waiting;
    let batches = 0;
    let stopped: string | null = null;
    let retryNext = retryFailed;

    setProgress({
      active: true,
      sent: 0,
      failed: 0,
      left,
      total: startingTotal,
      batches: 0,
      stopped: null,
    });

    try {
      while (true) {
        const result = await api<SendResult>(`/rounds/${roundId}/emails/send`, {
          method: 'POST',
          body: { retry_failed: retryNext },
        });
        retryNext = false;
        sent += result.sent;
        failed += result.failed;
        left = result.left;
        batches += 1;
        stopped = result.stopped;

        setProgress({
          active: !stopped && left > 0 && (result.sent > 0 || result.failed > 0),
          sent,
          failed,
          left,
          total: Math.max(startingTotal, sent + failed + left),
          batches,
          stopped,
        });

        await emailsQuery.mutate();

        if (stopped || left === 0 || (result.sent === 0 && result.failed === 0)) {
          break;
        }
      }

      if (!stopped) {
        push({
          message:
            sent === 0 && failed === 0
              ? 'No emails were waiting to be sent.'
              : `Finished sending: ${sent} sent${failed > 0 ? `, ${failed} failed` : ''}.`,
        });
      }
    } catch (error) {
      const apiErr = toError(error);
      if (apiErr.code === 'EMAIL_NOT_SET_UP') {
        setEmailNotSetUp(true);
      } else {
        setEmailError(apiErr);
      }
      setProgress((current) => (current ? { ...current, active: false } : null));
    } finally {
      setSending(false);
    }
  }

  async function handleDecline(req: RoundRequest) {
    setRequestError(null);
    setDecliningId(req.id);
    try {
      await api<RoundRequest>(`/rounds/${roundId}/requests/${req.id}/decline`, {
        method: 'POST',
      });
      await requestsQuery.mutate();
      push({ message: `Declined ${req.person_name}'s request and reopened the slot.` });
    } catch (error) {
      setRequestError(toError(error));
    } finally {
      setDecliningId(null);
    }
  }

  const loading = roundQuery.isLoading || emailsQuery.isLoading || requestsQuery.isLoading;
  const loadError: unknown = roundQuery.error ?? emailsQuery.error ?? requestsQuery.error;
  const isDemo = Boolean(round?.is_demo);
  const canSend = !isDemo && !emailNotSetUp && !sending;
  const hasWaiting = (emails?.waiting ?? 0) > 0;
  const hasFailed = (emails?.failed.length ?? 0) > 0;
  const sendDisabledReason = !hasWaiting && !sending ? 'There are no waiting emails.' : null;
  const percent =
    progress && progress.total > 0
      ? Math.min(100, Math.round(((progress.sent + progress.failed) / progress.total) * 100))
      : 0;

  return (
    <>
      <PageTitle
        title="Notices"
        subtitle={
          emails
            ? `${emails.waiting} waiting, ${emails.sent} sent, ${openCount} open request${openCount === 1 ? '' : 's'}`
            : undefined
        }
      />

      <div className={styles.content}>
        {loading ? <Waiting label="Loading notices and requests." /> : null}
        {loadError ? <ErrorNote error={toError(loadError)} /> : null}

        {!loading && emails ? (
          <>
            <section className={styles.section} aria-labelledby="email-heading">
              <div className={styles.sectionHead}>
                <h2 id="email-heading" className={styles.sectionTitle}>
                  Email delivery
                </h2>
                <span className={styles.sectionNote}>
                  Emails go out in batches of up to 20 per request.
                </span>
              </div>

              {isDemo ? (
                <div className={styles.noticeBand} role="status">
                  Demo rounds cannot send email. Copy private links from the People page to share them manually.
                </div>
              ) : null}

              {emailNotSetUp ? (
                <div className={styles.noticeBand} role="status">
                  Email is not set up on this server. Set the Gmail sender settings on the backend to send invitations and published notices.
                </div>
              ) : null}

              <ErrorNote error={emailError} />

              <div className={styles.metricsRow}>
                <div className={styles.metricCell}>
                  <span className={styles.metricValue}>{emails.waiting}</span>
                  <span className={styles.metricLabel}>Waiting to send</span>
                </div>
                <div className={styles.metricCell}>
                  <span className={styles.metricValue}>{emails.sent}</span>
                  <span className={styles.metricLabel}>Sent</span>
                </div>
                <div className={styles.metricCell}>
                  <span className={styles.metricValue}>{emails.failed.length}</span>
                  <span className={styles.metricLabel}>Failed</span>
                </div>
              </div>

              <div className={styles.actionsRow}>
                <Button
                  variant="primary"
                  busy={sending}
                  disabled={!canSend || !hasWaiting}
                  onClick={() => {
                    void runSendLoop(false);
                  }}
                >
                  {sending ? 'Sending batch' : hasWaiting ? `Send ${emails.waiting} waiting emails` : 'Send waiting emails'}
                </Button>
                <Button
                  variant="secondary"
                  busy={inviting}
                  disabled={isDemo || emailNotSetUp || inviting || sending}
                  onClick={() => {
                    void handleCreateInvitations();
                  }}
                >
                  Write invitations
                </Button>
                {sendDisabledReason ? <span className={styles.actionNote}>{sendDisabledReason}</span> : null}
                {hasFailed ? (
                  <Button
                    variant="secondary"
                    disabled={!canSend}
                    onClick={() => {
                      void runSendLoop(true);
                    }}
                  >
                    Retry {emails.failed.length} failed
                  </Button>
                ) : null}
              </div>

              {progress ? (
                <div className={styles.progressBox} role="status" aria-live="polite">
                  <div className={styles.progressHead}>
                    <span>
                      {progress.active
                        ? `Sending batch ${progress.batches + 1}`
                        : `Completed ${progress.batches} batch${progress.batches === 1 ? '' : 'es'}`}
                    </span>
                    <span>
                      {progress.sent} sent, {progress.failed} failed, {progress.left} left
                    </span>
                  </div>
                  <div className={styles.progressTrack} aria-hidden="true">
                    <div className={styles.progressBar} style={{ width: `${percent}%` }} />
                  </div>
                  {progress.stopped ? (
                    <div className={styles.stopNote}>{progress.stopped}</div>
                  ) : null}
                </div>
              ) : null}

              {emails.failed.length > 0 ? (
                <div className={styles.tableWrap}>
                  <table className={styles.table}>
                    <thead>
                      <tr>
                        <th scope="col">Person</th>
                        <th scope="col">Error</th>
                      </tr>
                    </thead>
                    <tbody>
                      {emails.failed.map((item, index) => (
                        <tr key={`${item.name}-${index}`}>
                          <td>{item.name}</td>
                          <td className={styles.subtle}>{item.error}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : null}

              {emails.no_email.length > 0 ? (
                <div className={styles.section}>
                  <div className={styles.sectionHead}>
                    <h3 className={styles.sectionTitle}>People without email</h3>
                    <span className={styles.sectionNote}>
                      {emails.no_email.length} active {emails.no_email.length === 1 ? 'person' : 'people'} cannot receive email notices.
                    </span>
                  </div>
                  <ul className={styles.namesList}>
                    {emails.no_email.map((name) => (
                      <li key={name}>{name}</li>
                    ))}
                  </ul>
                </div>
              ) : null}
            </section>

            <section className={styles.section} aria-labelledby="requests-heading">
              <div className={styles.sectionHead}>
                <h2 id="requests-heading" className={styles.sectionTitle}>
                  Reschedule requests
                </h2>
                <span className={styles.sectionNote}>
                  {openCount} open
                </span>
              </div>

              <ErrorNote error={requestError} />

              {requests.length === 0 ? (
                <Empty
                  title="No reschedule requests"
                  description="When a student or examiner reports they cannot make a booked viva, it appears here."
                />
              ) : (
                <div className={styles.tableWrap}>
                  <table className={styles.table}>
                    <thead>
                      <tr>
                        <th scope="col">Person</th>
                        <th scope="col">Viva</th>
                        <th scope="col">Reason</th>
                        <th scope="col">Status</th>
                        <th scope="col" className={styles.actionCol}>
                          Action
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {requests.map((req) => {
                        const status = requestTone(req.status);
                        return (
                          <tr key={req.id}>
                            <td>
                              <div className={styles.personMeta}>
                                <span>{req.person_name}</span>
                                <span className={styles.subtle}>
                                  {req.kind === 'student' ? 'Student' : 'Examiner'}
                                </span>
                              </div>
                            </td>
                            <td className={styles.mono}>
                              <div className={styles.personMeta}>
                                <span>{formatIstDateTime(req.start_at)}</span>
                                <span className={styles.subtle}>{req.student_name}</span>
                              </div>
                            </td>
                            <td className={styles.reasonText}>{req.reason}</td>
                            <td>
                              <Chip tone={status.tone}>{status.label}</Chip>
                            </td>
                            <td className={styles.actionCol}>
                              {req.status === 'open' ? (
                                <div className={styles.rowActions}>
                                  <Button
                                    variant="secondary"
                                    size="compact"
                                    busy={decliningId === req.id}
                                    disabled={decliningId !== null}
                                    onClick={() => {
                                      void handleDecline(req);
                                    }}
                                  >
                                    Decline
                                  </Button>
                                </div>
                              ) : (
                                <span className={styles.subtle}>{formatIstDateTime(req.created_at)}</span>
                              )}
                            </td>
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
      </div>
    </>
  );
}
