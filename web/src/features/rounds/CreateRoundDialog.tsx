'use client';

import type { FormEvent } from 'react';
import { useState } from 'react';
import { Button, Dialog, ErrorNote, Field } from '@/components/ui';
import { ApiError, api } from '@/lib/api/client';
import type { BreakWindow, Round } from '@/lib/api/types';
import { formatIstDayKey } from '@/lib/time';
import styles from './rounds.module.css';

export interface CreateRoundDialogProps {
  open: boolean;
  onClose: () => void;
  onCreated: (round: Round) => void;
}

function defaultDates(): { first: string; last: string } {
  const now = new Date();
  const tomorrow = new Date(now.getTime() + 86_400_000);
  return {
    first: formatIstDayKey(now),
    last: formatIstDayKey(tomorrow),
  };
}

export function CreateRoundDialog({ open, onClose, onCreated }: CreateRoundDialogProps) {
  const defaults = defaultDates();
  const [name, setName] = useState('');
  const [firstDay, setFirstDay] = useState(defaults.first);
  const [lastDay, setLastDay] = useState(defaults.last);
  const [dayStart, setDayStart] = useState('09:00');
  const [dayEnd, setDayEnd] = useState('17:00');
  const [breaks, setBreaks] = useState<Array<BreakWindow>>([
    { start: '12:30', end: '13:30' },
  ]);
  const [vivaMinutes, setVivaMinutes] = useState('30');
  const [gapMinutes, setGapMinutes] = useState('0');
  const [dailyLimit, setDailyLimit] = useState('4');
  const [noticeMinutes, setNoticeMinutes] = useState('360');
  const [requireSubject, setRequireSubject] = useState(true);
  const [availabilityOpen, setAvailabilityOpen] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);

  function updateBreak(index: number, field: 'start' | 'end', value: string) {
    setBreaks((current) =>
      current.map((item, idx) => (idx === index ? { ...item, [field]: value } : item)),
    );
  }

  function addBreak() {
    setBreaks((current) => [...current, { start: '15:00', end: '15:30' }]);
  }

  function removeBreak(index: number) {
    setBreaks((current) => current.filter((_, idx) => idx !== index));
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) {
      return;
    }
    setBusy(true);
    setError(null);

    try {
      const created = await api<Round>('/rounds', {
        method: 'POST',
        body: {
          name: name.trim(),
          first_day: firstDay,
          last_day: lastDay,
          day_start: dayStart,
          day_end: dayEnd,
          breaks,
          viva_minutes: Number(vivaMinutes),
          gap_minutes: Number(gapMinutes),
          daily_limit: Number(dailyLimit),
          notice_minutes: Number(noticeMinutes),
          require_subject: requireSubject,
          availability_open: availabilityOpen,
        },
      });
      onCreated(created);
    } catch (error_: unknown) {
      if (error_ instanceof ApiError) {
        setError(error_);
      } else {
        setError(new ApiError(0, 'CREATE_FAILED', 'Could not create the round. Try again.'));
      }
      setBusy(false);
    }
  }

  const fields = error?.fields ?? {};

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="New round"
      footer={
        <>
          <Button variant="quiet" onClick={onClose} disabled={busy}>
            Close
          </Button>
          <Button type="submit" form="create-round-form" variant="primary" busy={busy}>
            {busy ? 'Creating round' : 'Create round'}
          </Button>
        </>
      }
    >
      <form
        id="create-round-form"
        className={styles.formGrid}
        onSubmit={(event) => {
          void handleSubmit(event);
        }}
        noValidate
      >
        <div className={styles.fullSpan}>
          <Field
            label="Round name"
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder="Spring finals 2027"
            maxLength={120}
            required
            error={fields.name ?? null}
          />
        </div>

        <Field
          label="First day"
          type="date"
          value={firstDay}
          onChange={(event) => setFirstDay(event.target.value)}
          required
          error={fields.first_day ?? null}
        />

        <Field
          label="Last day"
          type="date"
          value={lastDay}
          onChange={(event) => setLastDay(event.target.value)}
          required
          error={fields.last_day ?? null}
        />

        <Field
          label="Day start (IST)"
          type="time"
          value={dayStart}
          onChange={(event) => setDayStart(event.target.value)}
          required
          error={fields.day_start ?? null}
        />

        <Field
          label="Day end (IST)"
          type="time"
          value={dayEnd}
          onChange={(event) => setDayEnd(event.target.value)}
          required
          error={fields.day_end ?? null}
        />

        <Field
          label="Viva length (minutes)"
          type="number"
          min={5}
          max={240}
          value={vivaMinutes}
          onChange={(event) => setVivaMinutes(event.target.value)}
          required
          error={fields.viva_minutes ?? null}
        />

        <Field
          label="Gap between vivas (minutes)"
          type="number"
          min={0}
          max={120}
          value={gapMinutes}
          onChange={(event) => setGapMinutes(event.target.value)}
          required
          error={fields.gap_minutes ?? null}
        />

        <Field
          label="Examiner daily limit"
          type="number"
          min={0}
          max={20}
          value={dailyLimit}
          onChange={(event) => setDailyLimit(event.target.value)}
          hint="0 means guide only."
          required
          error={fields.daily_limit ?? null}
        />

        <Field
          label="Notice period (minutes)"
          type="number"
          min={0}
          max={10_080}
          value={noticeMinutes}
          onChange={(event) => setNoticeMinutes(event.target.value)}
          hint="360 is 6 hours. Bookings inside this window are frozen during repairs."
          required
          error={fields.notice_minutes ?? null}
        />

        <div className={`${styles.fullSpan} ${styles.breaksBox}`}>
          <div className={styles.breaksHeader}>
            <span className={styles.breaksTitle}>Breaks (IST)</span>
            <Button variant="quiet" size="compact" onClick={addBreak}>
              Add break
            </Button>
          </div>
          {breaks.length === 0 ? (
            <span className="sr-only">No breaks</span>
          ) : (
            breaks.map((brk, index) => (
              <div key={index} className={styles.breakRow}>
                <Field
                  label="Start"
                  type="time"
                  value={brk.start}
                  onChange={(event) => updateBreak(index, 'start', event.target.value)}
                />
                <Field
                  label="End"
                  type="time"
                  value={brk.end}
                  onChange={(event) => updateBreak(index, 'end', event.target.value)}
                />
                <Button variant="quiet" size="compact" onClick={() => removeBreak(index)}>
                  Remove
                </Button>
              </div>
            ))
          )}
          {fields.breaks ? <ErrorNote error={{ message: fields.breaks }} /> : null}
        </div>

        <label className={`${styles.fullSpan} ${styles.checkboxRow}`}>
          <input
            type="checkbox"
            checked={requireSubject}
            onChange={(event) => setRequireSubject(event.target.checked)}
          />
          <span>Require examiners to match the student&apos;s subject</span>
        </label>

        <label className={`${styles.fullSpan} ${styles.checkboxRow}`}>
          <input
            type="checkbox"
            checked={availabilityOpen}
            onChange={(event) => setAvailabilityOpen(event.target.checked)}
          />
          <span>Allow students and examiners to update their availability</span>
        </label>

        {error ? (
          <div className={styles.fullSpan}>
            <ErrorNote error={error} />
          </div>
        ) : null}
      </form>
    </Dialog>
  );
}
