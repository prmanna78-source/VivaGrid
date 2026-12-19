'use client';

import { useState } from 'react';
import { Button, Select } from '@/components/ui';
import { formatIstTime } from '@/lib/time';
import type { Examiner, RepairChange, Room, Student } from '@/lib/api/types';
import type { DayGroup } from './helpers';
import styles from './timetable.module.css';

export interface WhatIfBarProps {
  examiners: ReadonlyArray<Examiner>;
  students: ReadonlyArray<Student>;
  rooms: ReadonlyArray<Room>;
  days: ReadonlyArray<DayGroup>;
  busy: boolean;
  onPreviewRepair: (change: RepairChange) => void;
}

export function WhatIfBar({
  examiners,
  students,
  rooms,
  days,
  busy,
  onPreviewRepair,
}: WhatIfBarProps) {
  const activeExaminers = examiners.filter((e) => e.active);
  const activeStudents = students.filter((s) => s.active);
  const activeRooms = rooms.filter((r) => r.active);

  const defaultTarget = activeExaminers[0]
    ? `examiner:${activeExaminers[0].id}`
    : activeStudents[0]
      ? `student:${activeStudents[0].id}`
      : activeRooms[0]
        ? `room:${activeRooms[0].id}`
        : '';

  const [target, setTarget] = useState(defaultTarget);
  const [action, setAction] = useState<'unavailable' | 'withdrawn'>('unavailable');
  const [dayKey, setDayKey] = useState(days[0]?.key ?? '');
  const [fromSlotId, setFromSlotId] = useState<number>(0);
  const [toSlotId, setToSlotId] = useState<number>(0);

  const effectiveTarget = target || defaultTarget;
  const [kind, rawId] = effectiveTarget.split(':');
  const id = Number(rawId);
  const isStudent = kind === 'student';
  const effectiveAction = isStudent ? action : 'unavailable';

  const currentDay = days.find((d) => d.key === dayKey) ?? days[0];
  const daySlots = currentDay?.slots ?? [];
  const effectiveFromId = daySlots.some((s) => s.id === fromSlotId)
    ? fromSlotId
    : (daySlots[0]?.id ?? 0);
  const effectiveToId = daySlots.some((s) => s.id === toSlotId)
    ? toSlotId
    : (daySlots.at(-1)?.id ?? 0);

  function handleSubmit() {
    if (!Number.isFinite(id)) {return;}
    if (effectiveAction === 'withdrawn' && isStudent) {
      onPreviewRepair({ type: 'withdrawn', student_id: id });
      return;
    }

    const fromIndex = daySlots.findIndex((s) => s.id === effectiveFromId);
    const toIndex = daySlots.findIndex((s) => s.id === effectiveToId);
    const start = Math.min(
      fromIndex === -1 ? 0 : fromIndex,
      toIndex === -1 ? daySlots.length - 1 : toIndex,
    );
    const end = Math.max(
      fromIndex === -1 ? 0 : fromIndex,
      toIndex === -1 ? daySlots.length - 1 : toIndex,
    );
    const slotIds = daySlots.slice(start, end + 1).map((s) => s.id);
    if (slotIds.length === 0) {return;}

    const validKind =
      kind === 'examiner' || kind === 'student' || kind === 'room'
        ? kind
        : 'examiner';

    onPreviewRepair({
      type: 'unavailable',
      kind: validKind,
      id,
      slot_ids: slotIds,
    });
  }

  return (
    <div className={styles.whatIfBar} role="region" aria-label="What-if repair">
      <span className={styles.whatIfText}>If</span>
      <Select
        aria-label="Person or room"
        className={styles.whatIfSelect}
        value={effectiveTarget}
        onChange={(e) => setTarget(e.target.value)}
      >
        {activeExaminers.length > 0 ? (
          <optgroup label="Examiners">
            {activeExaminers.map((examiner) => (
              <option key={examiner.id} value={`examiner:${examiner.id}`}>
                {examiner.name}
              </option>
            ))}
          </optgroup>
        ) : null}
        {activeStudents.length > 0 ? (
          <optgroup label="Students">
            {activeStudents.map((student) => (
              <option key={student.id} value={`student:${student.id}`}>
                {student.code} {student.name}
              </option>
            ))}
          </optgroup>
        ) : null}
        {activeRooms.length > 0 ? (
          <optgroup label="Rooms">
            {activeRooms.map((room) => (
              <option key={room.id} value={`room:${room.id}`}>
                {room.code} {room.name}
              </option>
            ))}
          </optgroup>
        ) : null}
      </Select>

      <span className={styles.whatIfText}>is</span>
      <Select
        aria-label="Change type"
        className={styles.whatIfSelect}
        value={effectiveAction}
        onChange={(e) =>
          setAction(e.target.value === 'withdrawn' ? 'withdrawn' : 'unavailable')
        }
      >
        <option value="unavailable">unavailable</option>
        {isStudent ? <option value="withdrawn">withdraws</option> : null}
      </Select>

      {effectiveAction === 'unavailable' && days.length > 0 ? (
        <>
          <span className={styles.whatIfText}>on</span>
          <Select
            aria-label="Day"
            className={styles.whatIfSelect}
            value={currentDay?.key ?? ''}
            onChange={(e) => setDayKey(e.target.value)}
          >
            {days.map((day) => (
              <option key={day.key} value={day.key}>
                {day.label}
              </option>
            ))}
          </Select>

          <span className={styles.whatIfText}>from</span>
          <Select
            aria-label="Start time"
            className={styles.whatIfSelect}
            value={String(effectiveFromId)}
            onChange={(e) => setFromSlotId(Number(e.target.value))}
          >
            {daySlots.map((slot) => (
              <option key={slot.id} value={String(slot.id)}>
                {formatIstTime(slot.start_at)}
              </option>
            ))}
          </Select>

          <span className={styles.whatIfText}>to</span>
          <Select
            aria-label="End time"
            className={styles.whatIfSelect}
            value={String(effectiveToId)}
            onChange={(e) => setToSlotId(Number(e.target.value))}
          >
            {daySlots.map((slot) => (
              <option key={slot.id} value={String(slot.id)}>
                {formatIstTime(slot.end_at)}
              </option>
            ))}
          </Select>
        </>
      ) : null}

      <Button
        variant="secondary"
        size="compact"
        busy={busy}
        disabled={!effectiveTarget || (effectiveAction === 'unavailable' && daySlots.length === 0)}
        onClick={handleSubmit}
      >
        Preview repair
      </Button>
    </div>
  );
}
