'use client';

import Link from 'next/link';
import { useMemo, useState } from 'react';
import {
  Button,
  Empty,
  ErrorNote,
  Select,
  Tabs,
  Waiting,
} from '@/components/ui';
import {
  useEmails,
  useExaminers,
  useRooms,
  useRound,
  useStudents,
  useTimetable,
  useTimetables,
} from '@/lib/api/hooks';
import type { Unscheduled } from '@/lib/api/types';
import { formatIstDayKey } from '@/lib/time';
import { ChangesTable } from './ChangesTable';
import { InspectorPanel } from './InspectorPanel';
import { LedgerStrip } from './LedgerStrip';
import { MobileDayList } from './MobileDayList';
import { OptionPickerDialog } from './OptionPickerDialog';
import { PublishDialog } from './PublishDialog';
import { TimetableGrid } from './TimetableGrid';
import { TimetableHeader } from './TimetableHeader';
import { UnscheduledMargin } from './UnscheduledMargin';
import { WhatIfBar } from './WhatIfBar';
import {
  buildExaminerMap,
  buildRoomMap,
  buildSlotMap,
  buildStudentMap,
  extractNearMissSlotIds,
  formatHighlightSummary,
  groupSlotsByDay,
  isSlotStarted,
} from './helpers';
import styles from './timetable.module.css';
import { isApiErrorLike, useTimetableActions } from './useTimetableActions';

export interface TimetableWorkspaceProps {
  roundId: string;
}

export function TimetableWorkspace({ roundId }: TimetableWorkspaceProps) {
  const roundQuery = useRound(roundId);
  const studentsQuery = useStudents(roundId);
  const examinersQuery = useExaminers(roundId);
  const roomsQuery = useRooms(roundId);
  const timetablesQuery = useTimetables(roundId);
  const emailsQuery = useEmails(roundId);

  const [selectedNumber, setSelectedNumber] = useState<number | null>(null);
  const [selectedDayKey, setSelectedDayKey] = useState('');
  const [highlight, setHighlight] = useState('everyone');
  const [selectedStudentId, setSelectedStudentId] = useState<number | null>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [whatIfOpen, setWhatIfOpen] = useState(false);
  const [previewFilter, setPreviewFilter] = useState<'all' | 'moved' | 'untouched'>('all');
  const [nearMissStudentId, setNearMissStudentId] = useState<number | null>(null);
  const [liveAnnouncement, setLiveAnnouncement] = useState('');
  const [nowMs] = useState(() => Date.now());

  const summaries = useMemo(() => timetablesQuery.data ?? [], [timetablesQuery.data]);
  const liveSummary = summaries.find((item) => item.is_live) ?? null;

  const resolvedNumber = useMemo(() => {
    if (selectedNumber !== null && summaries.some((item) => item.number === selectedNumber)) {
      return selectedNumber;
    }
    const latestDraft = summaries.find((item) => item.status === 'draft');
    if (latestDraft) {return latestDraft.number;}
    if (liveSummary) {return liveSummary.number;}
    return summaries[0]?.number ?? null;
  }, [selectedNumber, summaries, liveSummary]);

  const timetableQuery = useTimetable(roundId, resolvedNumber);
  const timetable = timetableQuery.data;

  const round = roundQuery.data;
  const studentsList = useMemo(() => studentsQuery.data ?? [], [studentsQuery.data]);
  const examinersList = useMemo(() => examinersQuery.data ?? [], [examinersQuery.data]);
  const roomsList = useMemo(() => roomsQuery.data ?? [], [roomsQuery.data]);

  const activeStudents = useMemo(() => studentsList.filter((s) => s.active), [studentsList]);
  const activeExaminers = useMemo(() => examinersList.filter((e) => e.active), [examinersList]);
  const activeRooms = useMemo(() => roomsList.filter((r) => r.active), [roomsList]);

  const studentsMap = useMemo(() => buildStudentMap(studentsList), [studentsList]);
  const examinersMap = useMemo(() => buildExaminerMap(examinersList), [examinersList]);
  const roomsMap = useMemo(() => buildRoomMap(roomsList), [roomsList]);
  const slotsMap = useMemo(() => buildSlotMap(round?.slots ?? []), [round?.slots]);
  const days = useMemo(() => groupSlotsByDay(round?.slots ?? []), [round?.slots]);

  const bookingsByDay = useMemo(() => {
    const counts = new Map<string, number>();
    for (const booking of timetable?.bookings ?? []) {
      const slot = slotsMap.get(booking.slot_id);
      if (!slot) {continue;}
      const key = formatIstDayKey(slot.start_at);
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    return counts;
  }, [slotsMap, timetable?.bookings]);

  const actions = useTimetableActions({
    roundId,
    timetable,
    resolvedNumber,
    liveSummary,
    activeStudentsCount: activeStudents.length,
    studentsMap,
    onSelectNumber: (number) => {
      setSelectedNumber(number);
      setSelectedDayKey('');
    },
    onClearSelection: () => setSelectedStudentId(null),
    onAnnounce: setLiveAnnouncement,
  });

  function handleToggleNearMiss(item: Unscheduled) {
    setNearMissStudentId((prev) => (prev === item.student_id ? null : item.student_id));
  }

  const nearMissSlots = useMemo(() => {
    if (!timetable || nearMissStudentId === null) {return new Set<number>();}
    const item = timetable.unscheduled.find((u) => u.student_id === nearMissStudentId);
    return item ? extractNearMissSlotIds(item) : new Set<number>();
  }, [timetable, nearMissStudentId]);

  const initialLoading =
    roundQuery.isLoading ||
    studentsQuery.isLoading ||
    examinersQuery.isLoading ||
    roomsQuery.isLoading ||
    timetablesQuery.isLoading;

  const initialError: unknown =
    roundQuery.error ??
    studentsQuery.error ??
    examinersQuery.error ??
    roomsQuery.error ??
    timetablesQuery.error ??
    timetableQuery.error;

  if (initialLoading) {
    return (
      <div className={styles.sheet}>
        <Waiting />
      </div>
    );
  }

  if (initialError && !round) {
    return (
      <div className={styles.sheet}>
        <div className={styles.topBar}>
          <ErrorNote
            error={
              isApiErrorLike(initialError)
                ? initialError
                : { message: 'This round could not be loaded.' }
            }
          />
        </div>
      </div>
    );
  }

  if (!round) {return null;}

  const hasPeople =
    activeStudents.length > 0 && activeExaminers.length > 0 && activeRooms.length > 0;

  if (!hasPeople) {
    return (
      <div className={styles.sheet}>
        <Empty
          title="No people or rooms yet"
          description="Import a CSV, or add students, examiners, and rooms one at a time."
          actions={
            <Link href={`/rounds/${roundId}/people`}>
              <Button variant="primary">Open people and rooms</Button>
            </Link>
          }
        />
      </div>
    );
  }

  const isDraft = timetable?.status === 'draft';
  const isPreview = Boolean(isDraft && timetable?.copied_from !== null);
  const firstBusyDay = days.find((day) => (bookingsByDay.get(day.key) ?? 0) > 0);
  const currentDay = days.find((d) => d.key === selectedDayKey) ?? firstBusyDay ?? days[0];
  const daySlots = currentDay?.slots ?? [];
  const selectedBooking =
    timetable && selectedStudentId !== null
      ? (timetable.bookings.find((b) => b.student_id === selectedStudentId) ?? null)
      : null;

  const frozenConflictCount = timetable
    ? timetable.conflicts.filter((c) => {
        const booking = timetable.bookings.find((b) => b.student_id === c.student_id);
        return Boolean(booking?.frozen);
      }).length
    : 0;

  const noticeHours = Math.round(round.notice_minutes / 60);
  const highlightSummary = timetable
    ? formatHighlightSummary(
        highlight,
        timetable,
        daySlots,
        examinersMap,
        roomsMap,
        studentsMap,
        round,
      )
    : null;

  return (
    <div className={styles.sheet}>
      <TimetableHeader
        timetable={timetable}
        round={round}
        liveSummary={liveSummary}
        isDraft={Boolean(isDraft)}
        isPreview={isPreview}
        frozenConflictCount={frozenConflictCount}
        activeGoal={actions.activeGoal}
        solvingKind={actions.solvingKind}
        solvingElapsed={actions.solvingElapsed}
        actionBusy={actions.actionBusy}
        staleReloadNeeded={actions.staleReloadNeeded}
        actionError={actions.actionError}
        whatIfOpen={whatIfOpen}
        previewFilter={previewFilter}
        onPreviewFilterChange={setPreviewFilter}
        onToggleWhatIf={() => setWhatIfOpen((prev) => !prev)}
        onGenerate={(goal) => void actions.handleGenerate(goal)}
        onDiscardDraft={() => void actions.handleDiscardDraft()}
        onOpenPublish={() => actions.setPublishOpen(true)}
        onReload={() => void actions.reloadAll()}
      />

      {!timetable ? (
        <Empty
          title="No timetable yet"
          description="Generate a timetable to give students a slot, two examiners, and a room."
          actions={
            <Button
              variant="primary"
              busy={actions.solvingKind === 'generate'}
              onClick={() => void actions.handleGenerate(actions.activeGoal)}
            >
              Generate timetable
            </Button>
          }
        />
      ) : (
        <>
          <div className={styles.desktopOnly}>
            {whatIfOpen ? (
              <WhatIfBar
                examiners={examinersList}
                students={studentsList}
                rooms={roomsList}
                days={days}
                busy={actions.solvingKind === 'repair'}
                onPreviewRepair={(change) => {
                  setPreviewFilter('all');
                  void actions.handleRepair([change]);
                }}
              />
            ) : null}

            <LedgerStrip timetable={timetable} totalStudents={activeStudents.length} />

            <div className={styles.controlsBar}>
              <Tabs
                ariaLabel="Round days"
                value={currentDay?.key ?? ''}
                onChange={setSelectedDayKey}
                items={days.map((day) => ({
                  id: day.key,
                  label: day.label,
                  count: bookingsByDay.get(day.key) ?? 0,
                }))}
              />

              <div className={styles.controlsRight}>
                <label className={styles.highlightWrap}>
                  <span>Highlight</span>
                  <Select
                    aria-label="Highlight person or room"
                    className={styles.whatIfSelect}
                    value={highlight}
                    onChange={(e) => setHighlight(e.target.value)}
                  >
                    <option value="everyone">Everyone</option>
                    <optgroup label="Examiners">
                      {activeExaminers.map((examiner) => (
                        <option key={examiner.id} value={`examiner:${examiner.id}`}>
                          {examiner.name}
                        </option>
                      ))}
                    </optgroup>
                    <optgroup label="Rooms">
                      {activeRooms.map((room) => (
                        <option key={room.id} value={`room:${room.id}`}>
                          {room.code} {room.name}
                        </option>
                      ))}
                    </optgroup>
                    <optgroup label="Students">
                      {activeStudents.map((student) => (
                        <option key={student.id} value={`student:${student.id}`}>
                          {student.code} {student.name}
                        </option>
                      ))}
                    </optgroup>
                  </Select>
                </label>

                <span className={styles.istNote}>All times IST</span>

                <Button
                  variant="secondary"
                  size="compact"
                  className={styles.drawerToggle}
                  onClick={() => setDrawerOpen((prev) => !prev)}
                >
                  {selectedBooking
                    ? 'Inspector'
                    : `Unscheduled (${timetable.unscheduled.length})`}
                </Button>
              </div>
            </div>

            {highlightSummary ? (
              <div className={styles.highlightFactBar}>
                <span>{highlightSummary}</span>
                <Button variant="quiet" size="compact" onClick={() => setHighlight('everyone')}>
                  Show everyone
                </Button>
              </div>
            ) : null}

            {actions.placingStudentId !== null ? (
              <div className={styles.placeBanner} role="status">
                <span>
                  Placing {studentsMap.get(actions.placingStudentId)?.name ?? 'student'}.
                  Choose a dashed target cell or press Escape to stop.
                </span>
                <Button variant="quiet" size="compact" onClick={actions.clearPlacing}>
                  Close
                </Button>
              </div>
            ) : null}

            <div className={styles.workspaceBody}>
              <TimetableGrid
                daySlots={daySlots}
                roomsList={activeRooms}
                bookings={timetable.bookings}
                moves={timetable.moves}
                conflicts={timetable.conflicts}
                students={studentsMap}
                examiners={examinersMap}
                slots={slotsMap}
                rooms={roomsMap}
                selectedStudentId={selectedStudentId}
                highlight={highlight}
                previewFilter={previewFilter}
                isPreview={isPreview}
                animateMove={actions.animateMove}
                noticeHours={noticeHours}
                nowMs={nowMs}
                nearMissSlots={nearMissSlots}
                placingStudentId={actions.placingStudentId}
                validOptions={actions.validOptions}
                onSelectBooking={(studentId) => {
                  setSelectedStudentId(studentId);
                  setDrawerOpen(true);
                }}
                onPickTargetCell={actions.handlePickTargetCell}
                onCancelPlace={actions.clearPlacing}
                onAnnounce={setLiveAnnouncement}
              />

              {selectedBooking ? (
                <InspectorPanel
                  booking={selectedBooking}
                  student={studentsMap.get(selectedBooking.student_id)}
                  examiners={examinersMap}
                  slots={slotsMap}
                  rooms={roomsMap}
                  conflicts={timetable.conflicts}
                  round={round}
                  isDraft={Boolean(isDraft)}
                  started={isSlotStarted(slotsMap.get(selectedBooking.slot_id), nowMs)}
                  busy={actions.actionBusy}
                  drawerOpen={drawerOpen}
                  onBack={() => setSelectedStudentId(null)}
                  onPlaceByHand={(id) => void actions.startPlaceByHand(id)}
                  onChangeExaminer={(id) => void actions.handleChangeExaminer(id)}
                  onTakeOff={(id) => void actions.handleTakeOff(id)}
                  onRecordWithdraw={(id) => {
                    setPreviewFilter('all');
                    void actions.handleRepair([{ type: 'withdrawn', student_id: id }]);
                  }}
                />
              ) : (
                <UnscheduledMargin
                  unscheduled={timetable.unscheduled}
                  students={studentsMap}
                  isDraft={Boolean(isDraft)}
                  nearMissStudentId={nearMissStudentId}
                  placingStudentId={actions.placingStudentId}
                  placingLoading={actions.placingLoading}
                  drawerOpen={drawerOpen}
                  onToggleNearMiss={handleToggleNearMiss}
                  onPlaceByHand={(id) => void actions.startPlaceByHand(id)}
                />
              )}
            </div>

            {isPreview ? (
              <ChangesTable
                moves={timetable.moves}
                students={studentsMap}
                slots={slotsMap}
                rooms={roomsMap}
                examiners={examinersMap}
              />
            ) : null}
          </div>

          <MobileDayList
            days={days}
            bookings={timetable.bookings}
            students={studentsMap}
            examiners={examinersMap}
            rooms={roomsMap}
          />

          <PublishDialog
            open={actions.publishOpen}
            timetable={timetable}
            liveNumber={liveSummary?.number ?? null}
            emailStatus={emailsQuery.data}
            busy={actions.actionBusy}
            onClose={() => actions.setPublishOpen(false)}
            onPublish={() => void actions.handlePublish()}
          />

          <OptionPickerDialog
            open={actions.pickerOpen}
            title={actions.pickerTitle}
            student={
              actions.pickerStudentId !== null
                ? studentsMap.get(actions.pickerStudentId)
                : undefined
            }
            options={actions.pickerOptions}
            slots={slotsMap}
            rooms={roomsMap}
            examiners={examinersMap}
            busy={actions.actionBusy}
            onClose={() => actions.setPickerOpen(false)}
            onPick={(option) => void actions.commitPlacement(option)}
          />
        </>
      )}

      <div className="sr-only" aria-live="polite">
        {liveAnnouncement}
      </div>
    </div>
  );
}
