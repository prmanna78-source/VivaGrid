'use client';

import { Button, Dialog } from '@/components/ui';
import { formatIstDay, formatIstTime } from '@/lib/time';
import type { Booking, Examiner, Room, Slot, Student } from '@/lib/api/types';
import { fullExaminerNames } from './helpers';
import styles from './timetable.module.css';

export interface OptionPickerDialogProps {
  open: boolean;
  title: string;
  student: Student | undefined;
  options: ReadonlyArray<Booking>;
  slots: ReadonlyMap<number, Slot>;
  rooms: ReadonlyMap<number, Room>;
  examiners: ReadonlyMap<number, Examiner>;
  busy: boolean;
  onClose: () => void;
  onPick: (option: Booking) => void;
}

export function OptionPickerDialog({
  open,
  title,
  student,
  options,
  slots,
  rooms,
  examiners,
  busy,
  onClose,
  onPick,
}: OptionPickerDialogProps) {
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={title}
      footer={
        <Button variant="quiet" disabled={busy} onClick={onClose}>
          Close
        </Button>
      }
    >
      <div className={styles.dialogBodyStack}>
        {student ? (
          <p className={styles.dialogMuted}>
            {student.code} {student.name}
          </p>
        ) : null}
        {options.length === 0 ? (
          <p>No valid examiner pairs are free here.</p>
        ) : (
          <div className={styles.optionList}>
            {options.map((option, index) => {
              const slot = slots.get(option.slot_id);
              const room = rooms.get(option.room_id);
              const when = slot
                ? `${formatIstDay(slot.start_at)}, ${formatIstTime(slot.start_at)}`
                : `Slot ${option.slot_id}`;
              const where = room ? room.code : `Room ${option.room_id}`;
              return (
                <button
                  key={`${option.slot_id}-${option.room_id}-${option.examiner_ids.join('-')}-${index}`}
                  type="button"
                  disabled={busy}
                  className={styles.optionButton}
                  onClick={() => onPick(option)}
                >
                  <span className={styles.bookingStudent}>
                    {fullExaminerNames(option.examiner_ids, examiners)}
                  </span>
                  <span className={styles.bookingExaminers}>
                    {when} in {where}
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </div>
    </Dialog>
  );
}
