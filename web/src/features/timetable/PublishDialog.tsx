'use client';

import { Button, Dialog } from '@/components/ui';
import type { EmailStatus, Timetable } from '@/lib/api/types';
import styles from './timetable.module.css';

export interface PublishDialogProps {
  open: boolean;
  timetable: Timetable;
  liveNumber: number | null;
  emailStatus: EmailStatus | undefined;
  busy: boolean;
  onClose: () => void;
  onPublish: () => void;
}

export function PublishDialog({
  open,
  timetable,
  liveNumber,
  emailStatus,
  busy,
  onClose,
  onPublish,
}: PublishDialogProps) {
  const noEmailCount = emailStatus?.no_email.length ?? 0;

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={`Publish Timetable ${timetable.number}?`}
      footer={
        <>
          <Button variant="quiet" disabled={busy} onClick={onClose}>
            Close
          </Button>
          <Button variant="primary" busy={busy} onClick={onPublish}>
            {busy ? 'Publishing' : 'Publish'}
          </Button>
        </>
      }
    >
      <div className={styles.dialogBodyStack}>
        <p>
          {liveNumber !== null
            ? `It replaces Timetable ${liveNumber}, which is live.`
            : 'It becomes the live timetable for this round.'}
        </p>
        {timetable.copied_from !== null ? (
          <p className={styles.dialogMuted}>
            {timetable.moves.length}{' '}
            {timetable.moves.length === 1 ? 'booking changes' : 'bookings change'}{' '}
            compared to Timetable {timetable.copied_from}. Publishing writes notices only for the people whose vivas changed.
          </p>
        ) : (
          <p className={styles.dialogMuted}>
            Publishing writes notices for placed students and examiners.
          </p>
        )}
        {noEmailCount > 0 ? (
          <p className={styles.dialogMuted}>
            {noEmailCount}{' '}
            {noEmailCount === 1 ? 'person has' : 'people have'} no email address.
          </p>
        ) : null}
      </div>
    </Dialog>
  );
}
