'use client';

import { useCallback, useEffect, useState } from 'react';
import { useSWRConfig } from 'swr';
import { useToast } from '@/components/ui';
import type { ErrorLike } from '@/components/ui';
import { api } from '@/lib/api/client';
import { apiKeys } from '@/lib/api/hooks';
import type {
  Booking,
  Goal,
  RepairChange,
  Student,
  Timetable,
  TimetableSummary,
} from '@/lib/api/types';

export function isApiErrorLike(
  error: unknown,
): error is ErrorLike & { status: number } {
  return (
    typeof error === 'object' &&
    error !== null &&
    'status' in error &&
    typeof error.status === 'number' &&
    'message' in error &&
    typeof error.message === 'string'
  );
}

interface UseTimetableActionsParams {
  roundId: string;
  timetable: Timetable | undefined;
  resolvedNumber: number | null;
  liveSummary: TimetableSummary | null;
  activeStudentsCount: number;
  studentsMap: ReadonlyMap<number, Student>;
  onSelectNumber: (number: number | null) => void;
  onClearSelection: () => void;
  onAnnounce: (message: string) => void;
}

export function useTimetableActions({
  roundId,
  timetable,
  resolvedNumber,
  liveSummary,
  activeStudentsCount,
  studentsMap,
  onSelectNumber,
  onClearSelection,
  onAnnounce,
}: UseTimetableActionsParams) {
  const { mutate } = useSWRConfig();
  const { push: pushToast } = useToast();

  const [activeGoal, setActiveGoal] = useState<Goal>('fairest');
  const [solvingKind, setSolvingKind] = useState<'generate' | 'repair' | null>(
    null,
  );
  const [solvingElapsed, setSolvingElapsed] = useState(0);
  const [actionBusy, setActionBusy] = useState(false);
  const [staleReloadNeeded, setStaleReloadNeeded] = useState(false);
  const [actionError, setActionError] = useState<ErrorLike | null>(null);
  const [animateMove, setAnimateMove] = useState(false);
  const [publishOpen, setPublishOpen] = useState(false);

  const [placingStudentId, setPlacingStudentId] = useState<number | null>(null);
  const [placingLoading, setPlacingLoading] = useState(false);
  const [validOptions, setValidOptions] = useState<Array<Booking>>([]);

  const [pickerTitle, setPickerTitle] = useState('');
  const [pickerStudentId, setPickerStudentId] = useState<number | null>(null);
  const [pickerOptions, setPickerOptions] = useState<Array<Booking>>([]);
  const [pickerOpen, setPickerOpen] = useState(false);

  useEffect(() => {
    if (!solvingKind) {return;}
    const interval = window.setInterval(() => {
      setSolvingElapsed((prev) => prev + 1);
    }, 1000);
    return () => window.clearInterval(interval);
  }, [solvingKind]);

  const reloadAll = useCallback(async () => {
    setStaleReloadNeeded(false);
    setActionError(null);
    await Promise.all([
      mutate(apiKeys.round(roundId)),
      mutate(apiKeys.timetables(roundId)),
      resolvedNumber !== null
        ? mutate(apiKeys.timetable(roundId, resolvedNumber))
        : Promise.resolve(),
      mutate(apiKeys.conflicts(roundId)),
      mutate(apiKeys.emails(roundId)),
    ]);
  }, [mutate, roundId, resolvedNumber]);

  const handleApiFailure = useCallback(
    (error: unknown) => {
      if (isApiErrorLike(error)) {
        setActionError(error);
        if (error.status === 409) {
          setStaleReloadNeeded(true);
        }
        pushToast({
          message: error.message,
          tone: 'correction',
          actionLabel: error.status === 409 ? 'Reload' : undefined,
          onAction:
            error.status === 409
              ? () => {
                  void reloadAll();
                }
              : undefined,
        });
        return;
      }
      pushToast({
        message: 'The server did not complete that action. Try again.',
        tone: 'correction',
      });
    },
    [pushToast, reloadAll],
  );

  function clearPlacing() {
    setPlacingStudentId(null);
    setValidOptions([]);
  }

  async function handleGenerate(goal: Goal) {
    setActiveGoal(goal);
    setActionError(null);
    setSolvingElapsed(0);
    setSolvingKind('generate');
    try {
      const created = await api<Timetable>(
        `/rounds/${roundId}/timetables/generate`,
        { method: 'POST', body: { goal } },
      );
      onSelectNumber(created.number);
      onClearSelection();
      clearPlacing();
      await mutate(apiKeys.timetables(roundId));
      await mutate(apiKeys.timetable(roundId, created.number), created, false);
      const statusText = created.metrics.proven_best
        ? 'Proven best.'
        : 'Best found in time.';
      pushToast({
        message: `Timetable ${created.number} is ready. ${created.metrics.scheduled} of ${activeStudentsCount} students placed. ${statusText}`,
      });
    } catch (error) {
      handleApiFailure(error);
    } finally {
      setSolvingKind(null);
    }
  }

  async function handleRepair(changes: Array<RepairChange>) {
    if (!timetable) {return;}
    setActionError(null);
    setSolvingElapsed(0);
    setSolvingKind('repair');
    try {
      const created = await api<Timetable>(
        `/rounds/${roundId}/timetables/repair`,
        {
          method: 'POST',
          body: { base: timetable.number, changes, move_nobody_else: false },
        },
      );
      onSelectNumber(created.number);
      onClearSelection();
      clearPlacing();
      setAnimateMove(true);
      window.setTimeout(() => setAnimateMove(false), 600);
      await mutate(apiKeys.timetables(roundId));
      await mutate(apiKeys.timetable(roundId, created.number), created, false);
      pushToast({
        message: `Repair preview is ready in Timetable ${created.number}. ${created.moves.length} ${created.moves.length === 1 ? 'booking moves' : 'bookings move'}.`,
      });
    } catch (error) {
      handleApiFailure(error);
    } finally {
      setSolvingKind(null);
    }
  }

  async function handleDiscardDraft() {
    if (!timetable || timetable.status !== 'draft') {return;}
    setActionBusy(true);
    setActionError(null);
    try {
      await api(`/rounds/${roundId}/timetables/${timetable.number}`, {
        method: 'DELETE',
      });
      onSelectNumber(liveSummary?.number ?? timetable.copied_from ?? null);
      onClearSelection();
      clearPlacing();
      await mutate(apiKeys.timetables(roundId));
      pushToast({ message: `Discarded draft Timetable ${timetable.number}.` });
    } catch (error) {
      handleApiFailure(error);
    } finally {
      setActionBusy(false);
    }
  }

  async function handlePublish() {
    if (!timetable) {return;}
    setActionBusy(true);
    setActionError(null);
    try {
      const published = await api<Timetable>(
        `/rounds/${roundId}/timetables/${timetable.number}/publish`,
        { method: 'POST' },
      );
      onSelectNumber(published.number);
      setPublishOpen(false);
      await Promise.all([
        mutate(apiKeys.round(roundId)),
        mutate(apiKeys.timetables(roundId)),
        mutate(apiKeys.timetable(roundId, published.number), published, false),
        mutate(apiKeys.emails(roundId)),
        mutate(apiKeys.conflicts(roundId)),
      ]);
      pushToast({
        message: `Timetable ${published.number} is published. Notices are ready to send.`,
      });
    } catch (error) {
      handleApiFailure(error);
    } finally {
      setActionBusy(false);
    }
  }

  async function startPlaceByHand(studentId: number) {
    if (!timetable || timetable.status !== 'draft') {return;}
    setPlacingStudentId(studentId);
    setPlacingLoading(true);
    setActionError(null);
    try {
      const options = await api<Array<Booking>>(
        `/rounds/${roundId}/timetables/${timetable.number}/options/${studentId}`,
      );
      setValidOptions(options);
      if (options.length === 0) {
        setPlacingStudentId(null);
        pushToast({
          message: 'There is no open slot and room for this student.',
        });
      } else {
        onAnnounce(
          `${options.length} valid placements found. Tab to a target cell or press Escape to cancel.`,
        );
      }
    } catch (error) {
      setPlacingStudentId(null);
      handleApiFailure(error);
    } finally {
      setPlacingLoading(false);
    }
  }

  async function commitPlacement(option: Booking) {
    if (!timetable || option.examiner_ids.length < 2) {return;}
    setActionBusy(true);
    setActionError(null);
    try {
      const updated = await api<Timetable>(
        `/rounds/${roundId}/timetables/${timetable.number}/bookings`,
        {
          method: 'PUT',
          body: {
            edit_number: timetable.edit_number,
            bookings: [
              {
                student_id: option.student_id,
                slot_id: option.slot_id,
                room_id: option.room_id,
                examiner_ids: [option.examiner_ids[0], option.examiner_ids[1]],
              },
            ],
            remove: [],
          },
        },
      );
      clearPlacing();
      setPickerOpen(false);
      await mutate(apiKeys.timetable(roundId, updated.number), updated, false);
      await mutate(apiKeys.timetables(roundId));
      const student = studentsMap.get(option.student_id);
      pushToast({
        message: `Placed ${student?.name ?? 'student'} and pinned the booking.`,
      });
    } catch (error) {
      handleApiFailure(error);
    } finally {
      setActionBusy(false);
    }
  }

  function handlePickTargetCell(slotId: number, roomId: number) {
    const matches = validOptions.filter(
      (opt) => opt.slot_id === slotId && opt.room_id === roomId,
    );
    if (matches.length === 0) {return;}
    if (matches.length === 1) {
      void commitPlacement(matches[0]);
      return;
    }
    setPickerTitle('Choose examiners');
    setPickerStudentId(matches[0].student_id);
    setPickerOptions(matches);
    setPickerOpen(true);
  }

  async function handleChangeExaminer(studentId: number) {
    if (!timetable || timetable.status !== 'draft') {return;}
    const current = timetable.bookings.find((b) => b.student_id === studentId);
    if (!current) {return;}
    setActionBusy(true);
    setActionError(null);
    try {
      const options = await api<Array<Booking>>(
        `/rounds/${roundId}/timetables/${timetable.number}/options/${studentId}`,
      );
      const sameSpot = options.filter(
        (opt) =>
          opt.slot_id === current.slot_id && opt.room_id === current.room_id,
      );
      setPickerTitle('Change examiner');
      setPickerStudentId(studentId);
      setPickerOptions(sameSpot.length > 0 ? sameSpot : options);
      setPickerOpen(true);
    } catch (error) {
      handleApiFailure(error);
    } finally {
      setActionBusy(false);
    }
  }

  async function handleTakeOff(studentId: number) {
    if (!timetable || timetable.status !== 'draft') {return;}
    setActionBusy(true);
    setActionError(null);
    try {
      const updated = await api<Timetable>(
        `/rounds/${roundId}/timetables/${timetable.number}/bookings`,
        {
          method: 'PUT',
          body: {
            edit_number: timetable.edit_number,
            bookings: [],
            remove: [studentId],
          },
        },
      );
      onClearSelection();
      await mutate(apiKeys.timetable(roundId, updated.number), updated, false);
      await mutate(apiKeys.timetables(roundId));
      const student = studentsMap.get(studentId);
      pushToast({
        message: `Took ${student?.name ?? 'student'} off Timetable ${updated.number}.`,
      });
    } catch (error) {
      handleApiFailure(error);
    } finally {
      setActionBusy(false);
    }
  }

  return {
    activeGoal,
    solvingKind,
    solvingElapsed,
    actionBusy,
    staleReloadNeeded,
    actionError,
    animateMove,
    publishOpen,
    setPublishOpen,
    placingStudentId,
    placingLoading,
    validOptions,
    pickerTitle,
    pickerStudentId,
    pickerOptions,
    pickerOpen,
    setPickerOpen,
    reloadAll,
    clearPlacing,
    handleGenerate,
    handleRepair,
    handleDiscardDraft,
    handlePublish,
    startPlaceByHand,
    commitPlacement,
    handlePickTargetCell,
    handleChangeExaminer,
    handleTakeOff,
  };
}
