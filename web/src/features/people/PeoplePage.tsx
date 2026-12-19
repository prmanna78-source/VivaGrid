'use client';

import { useMemo, useState } from 'react';
import { useSWRConfig } from 'swr';
import { Plus, Upload } from 'lucide-react';
import { PageTitle } from '@/components/app/PageTitle';
import { Button, Dialog, ErrorNote, Tabs, Waiting, useToast } from '@/components/ui';
import { api } from '@/lib/api/client';
import {
  apiKeys,
  useExaminers,
  useRooms,
  useRound,
  useStudents,
} from '@/lib/api/hooks';
import type { Examiner, OpenAllResult, Room, Student } from '@/lib/api/types';
import { AvailabilityDialog } from './AvailabilityDialog';
import { ImportDialog } from './ImportDialog';
import { LinksPanel } from './LinksPanel';
import { ExaminerDialog, RoomDialog, StudentDialog } from './RosterForms';
import { ExaminerTable, RoomTable, StudentTable } from './RosterTables';
import { toErrorLike } from './helpers';
import type { ImportKind, RosterKind } from './helpers';
import styles from './people.module.css';

type PeopleTab = 'students' | 'examiners' | 'rooms' | 'links';

interface AvailabilityTarget {
  kind: RosterKind;
  id: number;
  code: string;
  name: string;
}

interface RemoveTarget {
  kind: RosterKind;
  id: number;
  name: string;
}

export function PeoplePage({ roundId }: { roundId: string }) {
  const { mutate: globalMutate } = useSWRConfig();
  const { push } = useToast();

  const round = useRound(roundId);
  const students = useStudents(roundId);
  const examiners = useExaminers(roundId);
  const rooms = useRooms(roundId);

  const [tab, setTab] = useState<PeopleTab>('students');
  const [search, setSearch] = useState('');
  const [showInactive, setShowInactive] = useState(false);
  const [actionError, setActionError] = useState<unknown>(null);
  const [openingAll, setOpeningAll] = useState(false);

  const [studentModal, setStudentModal] = useState<{ open: boolean; item: Student | null }>({
    open: false,
    item: null,
  });
  const [examinerModal, setExaminerModal] = useState<{ open: boolean; item: Examiner | null }>({
    open: false,
    item: null,
  });
  const [roomModal, setRoomModal] = useState<{ open: boolean; item: Room | null }>({
    open: false,
    item: null,
  });
  const [availabilityTarget, setAvailabilityTarget] = useState<AvailabilityTarget | null>(null);
  const [importOpen, setImportOpen] = useState(false);
  const [removeTarget, setRemoveTarget] = useState<RemoveTarget | null>(null);
  const [removingBusy, setRemovingBusy] = useState(false);

  const allStudents = students.data;
  const allExaminers = examiners.data;
  const allRooms = rooms.data;

  const activeExaminers = useMemo(
    () => (allExaminers ?? []).filter((item) => item.active),
    [allExaminers],
  );
  const examinersById = useMemo(() => {
    const map = new Map<number, Examiner>();
    for (const examiner of allExaminers ?? []) {
      map.set(examiner.id, examiner);
    }
    return map;
  }, [allExaminers]);

  const query = search.trim().toLowerCase();

  const visibleStudents = useMemo(
    () =>
      (allStudents ?? []).filter((item) => {
        if (!showInactive && !item.active) {
          return false;
        }
        if (!query) {
          return true;
        }
        return (
          item.code.toLowerCase().includes(query) ||
          item.name.toLowerCase().includes(query) ||
          item.subject.toLowerCase().includes(query)
        );
      }),
    [allStudents, query, showInactive],
  );

  const visibleExaminers = useMemo(
    () =>
      (allExaminers ?? []).filter((item) => {
        if (!showInactive && !item.active) {
          return false;
        }
        if (!query) {
          return true;
        }
        return (
          item.code.toLowerCase().includes(query) ||
          item.name.toLowerCase().includes(query) ||
          item.subjects.some((subject) => subject.toLowerCase().includes(query))
        );
      }),
    [allExaminers, query, showInactive],
  );

  const visibleRooms = useMemo(
    () =>
      (allRooms ?? []).filter((item) => {
        if (!showInactive && !item.active) {
          return false;
        }
        if (!query) {
          return true;
        }
        return (
          item.code.toLowerCase().includes(query) ||
          item.name.toLowerCase().includes(query)
        );
      }),
    [allRooms, query, showInactive],
  );

  const activeStudentCount = (allStudents ?? []).filter((item) => item.active).length;
  const activeRoomCount = (allRooms ?? []).filter((item) => item.active).length;
  const defaultDailyLimit = round.data?.daily_limit ?? 4;
  const slots = round.data?.slots ?? [];

  async function refreshAll() {
    await Promise.all([
      students.mutate(),
      examiners.mutate(),
      rooms.mutate(),
      globalMutate(apiKeys.conflicts(roundId)),
      globalMutate(apiKeys.links(roundId)),
    ]);
  }

  async function handleSaved(message: string) {
    setActionError(null);
    push({ message });
    await refreshAll();
  }

  async function handleOpenAll() {
    setOpeningAll(true);
    setActionError(null);
    try {
      const result = await api<OpenAllResult>(
        `/rounds/${roundId}/availability/open-all`,
        { method: 'POST' },
      );
      push({
        message:
          result.opened === 0
            ? 'Everyone has already submitted availability.'
            : `Opened all slots for ${result.opened} ${result.opened === 1 ? 'person' : 'people'}.`,
      });
      await refreshAll();
    } catch (error_) {
      setActionError(error_);
    } finally {
      setOpeningAll(false);
    }
  }

  async function handleRestore(kind: RosterKind, id: number, name: string) {
    setActionError(null);
    try {
      await api(`/rounds/${roundId}/${kind}/${id}`, {
        method: 'PATCH',
        body: { active: true },
      });
      push({ message: `Restored ${name}.` });
      await refreshAll();
    } catch (error_) {
      setActionError(error_);
    }
  }

  async function confirmRemove() {
    if (!removeTarget) {
      return;
    }
    setRemovingBusy(true);
    setActionError(null);
    try {
      await api(`/rounds/${roundId}/${removeTarget.kind}/${removeTarget.id}`, {
        method: 'DELETE',
      });
      push({ message: `Removed ${removeTarget.name}.` });
      setRemoveTarget(null);
      await refreshAll();
    } catch (error_) {
      setActionError(error_);
    } finally {
      setRemovingBusy(false);
    }
  }

  function handlePrimaryAdd() {
    if (tab === 'students') {
      setStudentModal({ open: true, item: null });
    } else if (tab === 'examiners') {
      setExaminerModal({ open: true, item: null });
    } else if (tab === 'rooms') {
      setRoomModal({ open: true, item: null });
    }
  }

  const addLabel =
    tab === 'students'
      ? 'Add student'
      : tab === 'examiners'
        ? 'Add examiner'
        : tab === 'rooms'
          ? 'Add room'
          : null;

  const isLoading =
    round.isLoading || students.isLoading || examiners.isLoading || rooms.isLoading;
  const loadError: unknown =
    round.error ?? students.error ?? examiners.error ?? rooms.error;
  const defaultImportKind: ImportKind =
    tab === 'examiners' || tab === 'rooms' || tab === 'students' ? tab : 'students';

  return (
    <div className={styles.page}>
      <PageTitle
        title="People and rooms"
        subtitle={`${activeStudentCount} students, ${activeExaminers.length} examiners, ${activeRoomCount} rooms`}
        actions={
          <div className={styles.headerActions}>
            <Button
              variant="secondary"
              busy={openingAll}
              onClick={() => {
                void handleOpenAll();
              }}
              disabled={isLoading}
            >
              Open all times for people who haven’t submitted
            </Button>
            <Button variant="secondary" onClick={() => setImportOpen(true)}>
              <Upload size={15} strokeWidth={1.5} aria-hidden="true" />
              <span>Import CSV</span>
            </Button>
            {addLabel ? (
              <Button
                variant="primary"
                onClick={handlePrimaryAdd}
                disabled={tab === 'students' && activeExaminers.length === 0}
              >
                <Plus size={15} strokeWidth={1.75} aria-hidden="true" />
                <span>{addLabel}</span>
              </Button>
            ) : null}
          </div>
        }
      />

      <ErrorNote error={toErrorLike(loadError ?? actionError)} />

      <div className={styles.sheet}>
        <div className={styles.toolbar}>
          <Tabs
            ariaLabel="People and rooms sections"
            value={tab}
            onChange={(next) => {
              if (
                next === 'students' ||
                next === 'examiners' ||
                next === 'rooms' ||
                next === 'links'
              ) {
                setTab(next);
              }
            }}
            items={[
              { id: 'students', label: 'Students', count: activeStudentCount },
              { id: 'examiners', label: 'Examiners', count: activeExaminers.length },
              { id: 'rooms', label: 'Rooms', count: activeRoomCount },
              { id: 'links', label: 'Private links' },
            ]}
          />
          <div className={styles.toolbarRight}>
            <input
              type="search"
              className={styles.searchInput}
              placeholder="Search code or name"
              aria-label="Search code or name"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
            {tab !== 'links' ? (
              <label className={styles.toggleLabel}>
                <input
                  type="checkbox"
                  checked={showInactive}
                  onChange={(event) => setShowInactive(event.target.checked)}
                />
                <span>Show removed</span>
              </label>
            ) : null}
          </div>
        </div>

        {isLoading ? (
          <Waiting label="Loading people and rooms." />
        ) : tab === 'students' ? (
          <StudentTable
            students={visibleStudents}
            examinersById={examinersById}
            showInactive={showInactive}
            hasExaminers={activeExaminers.length > 0}
            onAdd={() => setStudentModal({ open: true, item: null })}
            onEdit={(item) => setStudentModal({ open: true, item })}
            onAvailability={(item) =>
              setAvailabilityTarget({
                kind: 'students',
                id: item.id,
                code: item.code,
                name: item.name,
              })
            }
            onToggleActive={(item) => {
              if (item.active) {
                setActionError(null);
                setRemoveTarget({ kind: 'students', id: item.id, name: item.name });
              } else {
                void handleRestore('students', item.id, item.name);
              }
            }}
          />
        ) : tab === 'examiners' ? (
          <ExaminerTable
            examiners={visibleExaminers}
            defaultDailyLimit={defaultDailyLimit}
            showInactive={showInactive}
            onAdd={() => setExaminerModal({ open: true, item: null })}
            onEdit={(item) => setExaminerModal({ open: true, item })}
            onAvailability={(item) =>
              setAvailabilityTarget({
                kind: 'examiners',
                id: item.id,
                code: item.code,
                name: item.name,
              })
            }
            onToggleActive={(item) => {
              if (item.active) {
                setActionError(null);
                setRemoveTarget({ kind: 'examiners', id: item.id, name: item.name });
              } else {
                void handleRestore('examiners', item.id, item.name);
              }
            }}
          />
        ) : tab === 'rooms' ? (
          <RoomTable
            rooms={visibleRooms}
            showInactive={showInactive}
            onAdd={() => setRoomModal({ open: true, item: null })}
            onEdit={(item) => setRoomModal({ open: true, item })}
            onAvailability={(item) =>
              setAvailabilityTarget({
                kind: 'rooms',
                id: item.id,
                code: item.code,
                name: item.name,
              })
            }
            onToggleActive={(item) => {
              if (item.active) {
                setActionError(null);
                setRemoveTarget({ kind: 'rooms', id: item.id, name: item.name });
              } else {
                void handleRestore('rooms', item.id, item.name);
              }
            }}
          />
        ) : (
          <LinksPanel roundId={roundId} search={search} />
        )}
      </div>

      {studentModal.open ? (
        <StudentDialog
          key={`student-${studentModal.item?.id ?? 'new'}`}
          roundId={roundId}
          open={studentModal.open}
          student={studentModal.item}
          activeExaminers={activeExaminers}
          onClose={() => setStudentModal({ open: false, item: null })}
          onSaved={(message) => {
            void handleSaved(message);
          }}
        />
      ) : null}

      {examinerModal.open ? (
        <ExaminerDialog
          key={`examiner-${examinerModal.item?.id ?? 'new'}`}
          roundId={roundId}
          open={examinerModal.open}
          examiner={examinerModal.item}
          defaultDailyLimit={defaultDailyLimit}
          onClose={() => setExaminerModal({ open: false, item: null })}
          onSaved={(message) => {
            void handleSaved(message);
          }}
        />
      ) : null}

      {roomModal.open ? (
        <RoomDialog
          key={`room-${roomModal.item?.id ?? 'new'}`}
          roundId={roundId}
          open={roomModal.open}
          room={roomModal.item}
          onClose={() => setRoomModal({ open: false, item: null })}
          onSaved={(message) => {
            void handleSaved(message);
          }}
        />
      ) : null}

      {availabilityTarget ? (
        <AvailabilityDialog
          key={`avail-${availabilityTarget.kind}-${availabilityTarget.id}`}
          roundId={roundId}
          target={availabilityTarget}
          slots={slots}
          onClose={() => setAvailabilityTarget(null)}
          onSaved={(message) => {
            void handleSaved(message);
          }}
        />
      ) : null}

      {importOpen ? (
        <ImportDialog
          roundId={roundId}
          open={importOpen}
          defaultKind={defaultImportKind}
          onClose={() => setImportOpen(false)}
          onImported={(_kind, result) => {
            push({
              message: `Imported ${result.created} new and updated ${result.updated} existing.`,
            });
            void refreshAll();
          }}
        />
      ) : null}

      <Dialog
        open={Boolean(removeTarget)}
        onClose={() => setRemoveTarget(null)}
        title="Remove from round"
        footer={
          <div className={styles.dialogFooterEnd}>
            <Button
              variant="quiet"
              onClick={() => setRemoveTarget(null)}
              disabled={removingBusy}
            >
              Cancel
            </Button>
            <Button
              variant="danger"
              busy={removingBusy}
              onClick={() => {
                void confirmRemove();
              }}
            >
              Remove
            </Button>
          </div>
        }
      >
        <ErrorNote error={toErrorLike(actionError)} />
        <p>
          Remove <strong>{removeTarget?.name}</strong> from this round? You can restore them later
          by turning on Show removed.
        </p>
      </Dialog>
    </div>
  );
}
