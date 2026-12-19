import type { ErrorLike } from '@/components/ui';
import { ApiError } from '@/lib/api/client';
import type { Slot } from '@/lib/api/types';
import { formatIstDay, formatIstDayKey } from '@/lib/time';

export type RosterKind = 'students' | 'examiners' | 'rooms';
export type ImportKind = 'students' | 'examiners' | 'rooms' | 'availability';

export interface SlotDayGroup {
  dayKey: string;
  label: string;
  slots: Array<Slot>;
}

export function toErrorLike(error: unknown): ErrorLike | null {
  if (!error) {
    return null;
  }
  if (error instanceof ApiError) {
    return {
      message: error.message,
      fields: error.fields,
      requestId: error.requestId,
    };
  }
  if (error instanceof Error) {
    return { message: error.message };
  }
  return { message: 'Something went wrong. Try again.' };
}

export function getFieldErrors(error: unknown): Record<string, string> {
  if (error instanceof ApiError && error.fields) {
    return error.fields;
  }
  return {};
}

export function groupSlotsByDay(slots: Array<Slot>): Array<SlotDayGroup> {
  const groups = new Map<string, SlotDayGroup>();
  const sorted = [...slots].sort((a, b) => a.start_at.localeCompare(b.start_at));
  for (const slot of sorted) {
    const dayKey = formatIstDayKey(slot.start_at);
    const existing = groups.get(dayKey);
    if (existing) {
      existing.slots.push(slot);
    } else {
      groups.set(dayKey, {
        dayKey,
        label: formatIstDay(slot.start_at),
        slots: [slot],
      });
    }
  }
  return [...groups.values()];
}

export function formatCsvSubjects(subjects: Array<string>): string {
  return subjects.join(', ');
}

export function parseSubjects(raw: string): Array<string> {
  return raw
    .split(/[,|]/)
    .map((item) => item.trim())
    .filter((item) => item.length > 0);
}
