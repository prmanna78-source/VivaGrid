'use client';

import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import Link from 'next/link';
import { Button, Chip, ErrorNote, Waiting, useToast } from '@/components/ui';
import { ApiError, api } from '@/lib/api/client';
import type { MyBooking, MyPage } from '@/lib/api/types';
import { formatIstDateTime, formatIstDay, formatIstDayKey, formatIstTime } from '@/lib/time';
import { AvailabilityEditor } from './AvailabilityEditor';
import { CantMakeDialog } from './CantMakeDialog';
import styles from './private.module.css';

function requestStatusLabel(status: string): string {
  if (status === 'open') {
    return 'Waiting for coordinator';
  }
  if (status === 'declined') {
    return 'Declined';
  }
  if (status === 'resolved') {
    return 'Resolved';
  }
  return status;
}

function subscribeHash(callback: () => void): () => void {
  window.addEventListener('hashchange', callback);
  return () => {
    window.removeEventListener('hashchange', callback);
  };
}

function getHashToken(): string {
  const hash = window.location.hash;
  return hash.startsWith('#') ? hash.slice(1).trim() : '';
}

function getServerHashToken(): string | null {
  return null;
}

function calendarPath(calendarUrl: string): string {
  const url = new URL(calendarUrl, 'http://calendar.local');
  return `${url.pathname}${url.search}`;
}

interface CalendarActionsProps {
  calendarUrl: string;
  hasBookings: boolean;
  copied: boolean;
  onCopy: () => void;
}

function CalendarActions({
  calendarUrl,
  hasBookings,
  copied,
  onCopy,
}: CalendarActionsProps) {
  return (
    <>
      <div className={styles.calendarActions}>
        <Button
          variant="secondary"
          className={styles.calendarButton}
          onClick={onCopy}
        >
          {copied ? 'Calendar link copied' : 'Copy calendar link'}
        </Button>
        {hasBookings ? (
          <a
            className={styles.calendarButton}
            href={calendarPath(calendarUrl)}
            download="my-vivas.ics"
          >
            Download .ics
          </a>
        ) : null}
      </div>
      <p className={styles.calendarNote}>
        Paste the link into your calendar app and it will follow changes, though that can take a few hours. The downloaded file won&apos;t update.
      </p>
    </>
  );
}

export function PrivatePageView() {
  const toast = useToast();
  const token = useSyncExternalStore(subscribeHash, getHashToken, getServerHashToken);
  const [data, setData] = useState<MyPage | null>(null);
  const [loadError, setLoadError] = useState<ApiError | null>(null);
  const [resolvedToken, setResolvedToken] = useState<string | null>(null);

  const [savingAvailability, setSavingAvailability] = useState(false);
  const [availabilityError, setAvailabilityError] = useState<ApiError | null>(null);
  const [availabilityVersion, setAvailabilityVersion] = useState(0);

  const [requestTarget, setRequestTarget] = useState<MyBooking | null>(null);
  const [sendingRequest, setSendingRequest] = useState(false);
  const [requestError, setRequestError] = useState<ApiError | null>(null);

  const [copiedCalendar, setCopiedCalendar] = useState(false);
  const markedReadRef = useRef(false);

  useEffect(() => {
    if (!token) {
      return;
    }

    let active = true;

    api<MyPage>('/my', { token })
      .then((page) => {
        if (!active) {
          return;
        }
        setData(page);
        setLoadError(null);
        setResolvedToken(token);

        const hasUnread = page.notices.some((notice) => notice.read_at === null);
        if (hasUnread && !markedReadRef.current) {
          markedReadRef.current = true;
          void api<void>('/my/notices/read', { method: 'POST', token }).catch(() => {
            markedReadRef.current = false;
          });
        }
      })
      .catch((error: unknown) => {
        if (!active) {
          return;
        }
        setData(null);
        if (error instanceof ApiError) {
          setLoadError(error);
        } else {
          setLoadError(
            new ApiError(0, 'LOAD_FAILED', 'This page could not be loaded. Try again.'),
          );
        }
        setResolvedToken(token);
      });

    return () => {
      active = false;
    };
  }, [token]);

  const bookingsByDay = useMemo(() => {
    if (!data) {
      return [];
    }
    const map = new Map<string, { label: string; items: Array<MyBooking> }>();
    for (const booking of data.bookings) {
      const key = formatIstDayKey(booking.start_at);
      const group = map.get(key);
      if (group) {
        group.items.push(booking);
      } else {
        map.set(key, { label: formatIstDay(booking.start_at), items: [booking] });
      }
    }
    return Array.from(map.entries());
  }, [data]);

  const openRequestSlotIds = useMemo(() => {
    if (!data) {
      return new Set<number>();
    }
    return new Set(
      data.requests.filter((req) => req.status === 'open').map((req) => req.slot_id),
    );
  }, [data]);

  const slotLabelById = useMemo(() => {
    const map = new Map<number, string>();
    if (!data) {
      return map;
    }
    for (const slot of data.slots) {
      map.set(slot.id, formatIstDateTime(slot.start_at));
    }
    return map;
  }, [data]);

  async function handleCopyCalendar() {
    if (!data) {
      return;
    }
    try {
      await navigator.clipboard.writeText(data.calendar_url);
      setCopiedCalendar(true);
      toast.push({ message: 'Calendar link copied.' });
      window.setTimeout(() => setCopiedCalendar(false), 2500);
    } catch {
      toast.push({
        message: 'The link could not be copied. Copy it from your browser instead.',
        tone: 'correction',
      });
    }
  }

  async function handleSaveAvailability(slotIds: Array<number>) {
    if (!token) {
      return;
    }
    setSavingAvailability(true);
    setAvailabilityError(null);
    try {
      const updated = await api<MyPage>('/my/availability', {
        method: 'PUT',
        token,
        body: { slot_ids: slotIds },
      });
      setData(updated);
      setAvailabilityVersion((value) => value + 1);
      toast.push({ message: 'Availability saved.' });
    } catch (error: unknown) {
      if (error instanceof ApiError) {
        setAvailabilityError(error);
      } else {
        setAvailabilityError(
          new ApiError(0, 'SAVE_FAILED', 'Your availability could not be saved. Try again.'),
        );
      }
    } finally {
      setSavingAvailability(false);
    }
  }

  async function handleSendRequest(slotId: number, reason: string) {
    if (!token) {
      return;
    }
    setSendingRequest(true);
    setRequestError(null);
    try {
      await api('/my/requests', {
        method: 'POST',
        token,
        body: { slot_id: slotId, reason },
      });
      const refreshed = await api<MyPage>('/my', { token });
      setData(refreshed);
      setAvailabilityVersion((value) => value + 1);
      setRequestTarget(null);
      toast.push({ message: 'Request sent to the coordinator.' });
    } catch (error: unknown) {
      if (error instanceof ApiError) {
        setRequestError(error);
      } else {
        setRequestError(
          new ApiError(0, 'REQUEST_FAILED', 'Your request could not be sent. Try again.'),
        );
      }
    } finally {
      setSendingRequest(false);
    }
  }

  const loading = token === null || (token !== '' && resolvedToken !== token);

  if (loading) {
    return (
      <main className={styles.page}>
        <div className={styles.sheet}>
          <header className={styles.header}>
            <Link href="/" className={styles.brand}>
              VivaGrid
            </Link>
          </header>
          <div className={styles.stateBlock}>
            <Waiting label="Loading your page." />
          </div>
        </div>
      </main>
    );
  }

  if (token === '' || loadError?.status === 401) {
    return (
      <main className={styles.page}>
        <div className={styles.sheet}>
          <header className={styles.header}>
            <Link href="/" className={styles.brand}>
              VivaGrid
            </Link>
          </header>
          <div className={styles.stateBlock}>
            <h1 className={styles.stateTitle}>This link no longer works</h1>
            <p className={styles.stateText}>
              Ask the coordinator for a new private link to view your viva and availability.
            </p>
          </div>
        </div>
      </main>
    );
  }

  if (loadError?.status === 404) {
    return (
      <main className={styles.page}>
        <div className={styles.sheet}>
          <header className={styles.header}>
            <Link href="/" className={styles.brand}>
              VivaGrid
            </Link>
          </header>
          <div className={styles.stateBlock}>
            <h1 className={styles.stateTitle}>This demo has ended</h1>
            <p className={styles.stateText}>
              Demos last 24 hours. Start a new demo from the home page if you want to explore again.
            </p>
            <Link href="/" className={styles.brand}>
              Go to VivaGrid
            </Link>
          </div>
        </div>
      </main>
    );
  }

  if (loadError || !data) {
    return (
      <main className={styles.page}>
        <div className={styles.sheet}>
          <header className={styles.header}>
            <Link href="/" className={styles.brand}>
              VivaGrid
            </Link>
          </header>
          <div className={styles.stateBlock}>
            <ErrorNote error={loadError ?? { message: 'This page could not be loaded.' }} />
          </div>
        </div>
      </main>
    );
  }

  const isStudent = data.kind === 'student';

  return (
    <main className={styles.page}>
      <div className={styles.sheet}>
        <header className={styles.header}>
          <Link href="/" className={styles.brand}>
            VivaGrid
          </Link>
          <span className={styles.roundName}>{data.round_name}</span>
        </header>

        <section className={styles.section}>
          <h1 className={styles.personName}>{data.name}</h1>
        </section>

        <section className={styles.section} aria-labelledby="viva-heading">
          <h2 className={styles.sectionTitle} id="viva-heading">
            {isStudent ? 'Your viva' : `Your vivas (${data.bookings.length})`}
          </h2>

          {data.bookings.length === 0 ? (
            <p className={styles.mutedText}>
              {isStudent
                ? 'Your viva has not been published yet.'
                : 'No vivas are assigned to you in the published timetable yet.'}
            </p>
          ) : isStudent ? (
            data.bookings.map((booking) => (
              <div key={booking.slot_id} className={styles.vivaCard}>
                <div className={styles.vivaDay}>{formatIstDay(booking.start_at)}</div>
                <div className={styles.vivaTime}>
                  {formatIstTime(booking.start_at)} to {formatIstTime(booking.end_at)} IST
                </div>
                <dl className={styles.vivaDetails}>
                  <dt className={styles.detailLabel}>Room</dt>
                  <dd className={styles.detailValue}>{booking.room_name}</dd>
                  <dt className={styles.detailLabel}>Examiners</dt>
                  <dd className={styles.detailValue}>
                    {booking.examiner_names.join(', ') || 'None listed'}
                  </dd>
                </dl>
                <div className={styles.actionsRow}>
                  <CalendarActions
                    calendarUrl={data.calendar_url}
                    hasBookings={data.bookings.length > 0}
                    copied={copiedCalendar}
                    onCopy={() => {
                      void handleCopyCalendar();
                    }}
                  />
                  {openRequestSlotIds.has(booking.slot_id) ? (
                    <Chip tone="marked">Request sent</Chip>
                  ) : (
                    <Button
                      variant="secondary"
                      className={styles.touchButton}
                      onClick={() => {
                        setRequestError(null);
                        setRequestTarget(booking);
                      }}
                    >
                      I can&apos;t make this
                    </Button>
                  )}
                </div>
              </div>
            ))
          ) : (
            <>
              {bookingsByDay.map(([dayKey, group]) => (
                <div key={dayKey} className={styles.examinerDayGroup}>
                  <h3 className={styles.dayHeading}>{group.label}</h3>
                  {group.items.map((booking) => {
                    const otherExaminers = booking.examiner_names.filter(
                      (name) => name !== data.name,
                    );
                    return (
                      <div
                        key={`${booking.slot_id}-${booking.student_name}`}
                        className={styles.examinerBooking}
                      >
                        <div className={styles.examinerBookingTop}>
                          <span className={styles.examinerSlotTime}>
                            {formatIstTime(booking.start_at)} to {formatIstTime(booking.end_at)}
                          </span>
                          <span className={styles.examinerRoom}>{booking.room_name}</span>
                        </div>
                        <span className={styles.detailValue}>{booking.student_name}</span>
                        {otherExaminers.length > 0 ? (
                          <span className={styles.examinerMeta}>
                            With {otherExaminers.join(', ')}
                          </span>
                        ) : null}
                        <div className={styles.inlineAction}>
                          {openRequestSlotIds.has(booking.slot_id) ? (
                            <Chip tone="marked">Request sent</Chip>
                          ) : (
                            <Button
                              variant="secondary"
                              size="compact"
                              onClick={() => {
                                setRequestError(null);
                                setRequestTarget(booking);
                              }}
                            >
                              I can&apos;t make this
                            </Button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              ))}
              <CalendarActions
                calendarUrl={data.calendar_url}
                hasBookings={data.bookings.length > 0}
                copied={copiedCalendar}
                onCopy={() => {
                  void handleCopyCalendar();
                }}
              />
            </>
          )}
        </section>

        {data.notices.length > 0 ? (
          <section className={styles.section} aria-labelledby="notices-heading">
            <h2 className={styles.sectionTitle} id="notices-heading">
              Notices ({data.notices.length})
            </h2>
            <div className={styles.noticeList}>
              {data.notices.map((notice) => (
                <article
                  key={notice.id}
                  className={[
                    styles.noticeItem,
                    notice.read_at === null ? styles.noticeItemUnread : '',
                  ]
                    .filter(Boolean)
                    .join(' ')}
                >
                  <div className={styles.noticeHead}>
                    {notice.read_at === null ? <Chip tone="marked">New</Chip> : <span>Notice</span>}
                    <span>{formatIstDateTime(notice.created_at)}</span>
                  </div>
                  <p className={styles.noticeBody}>{notice.body}</p>
                </article>
              ))}
            </div>
          </section>
        ) : null}

        {data.requests.length > 0 ? (
          <section className={styles.section} aria-labelledby="requests-heading">
            <h2 className={styles.sectionTitle} id="requests-heading">
              Your requests ({data.requests.length})
            </h2>
            <div className={styles.requestList}>
              {data.requests.map((request) => (
                <div
                  key={`${request.slot_id}-${request.created_at}`}
                  className={styles.requestItem}
                >
                  <div className={styles.requestTop}>
                    <strong>{slotLabelById.get(request.slot_id) ?? 'Requested slot'}</strong>
                    <Chip tone={request.status === 'open' ? 'marked' : 'neutral'}>
                      {requestStatusLabel(request.status)}
                    </Chip>
                  </div>
                  <span className={styles.mutedText}>{request.reason}</span>
                </div>
              ))}
            </div>
          </section>
        ) : null}

        <AvailabilityEditor
          key={availabilityVersion}
          slots={data.slots}
          writable={data.writable}
          submittedAt={data.submitted_at}
          saving={savingAvailability}
          error={availabilityError}
          onSave={handleSaveAvailability}
        />
      </div>

      <p className={styles.footerNote}>All times are IST. Bookmark this private link.</p>

      <CantMakeDialog
        booking={requestTarget}
        busy={sendingRequest}
        error={requestError}
        onClose={() => {
          setRequestTarget(null);
          setRequestError(null);
        }}
        onSubmit={handleSendRequest}
      />
    </main>
  );
}
