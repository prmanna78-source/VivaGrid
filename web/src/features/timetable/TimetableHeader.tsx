'use client';

import { useEffect, useRef, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { Button, Chip, ErrorNote } from '@/components/ui';
import type { ErrorLike } from '@/components/ui';
import type { Goal, RoundDetail, Timetable, TimetableSummary } from '@/lib/api/types';
import {
  GOAL_OPTIONS,
  formatElapsedClock,
  formatGoalProgress,
  slugifyRoundName,
} from './helpers';
import styles from './timetable.module.css';

export interface TimetableHeaderProps {
  timetable: Timetable | undefined;
  round: RoundDetail;
  liveSummary: TimetableSummary | null;
  isDraft: boolean;
  isPreview: boolean;
  frozenConflictCount: number;
  activeGoal: Goal;
  solvingKind: 'generate' | 'repair' | null;
  solvingElapsed: number;
  actionBusy: boolean;
  staleReloadNeeded: boolean;
  actionError: ErrorLike | null;
  whatIfOpen: boolean;
  previewFilter: 'all' | 'moved' | 'untouched';
  onPreviewFilterChange: (mode: 'all' | 'moved' | 'untouched') => void;
  onToggleWhatIf: () => void;
  onGenerate: (goal: Goal) => void;
  onDiscardDraft: () => void;
  onOpenPublish: () => void;
  onReload: () => void;
}

export function TimetableHeader({
  timetable,
  round,
  liveSummary,
  isDraft,
  isPreview,
  frozenConflictCount,
  activeGoal,
  solvingKind,
  solvingElapsed,
  actionBusy,
  staleReloadNeeded,
  actionError,
  whatIfOpen,
  previewFilter,
  onPreviewFilterChange,
  onToggleWhatIf,
  onGenerate,
  onDiscardDraft,
  onOpenPublish,
  onReload,
}: TimetableHeaderProps) {
  const [generateMenuOpen, setGenerateMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const exportsLiveTimetable = Boolean(
    timetable && isDraft && liveSummary && timetable.number !== liveSummary.number,
  );
  const calendarTitle = exportsLiveTimetable
    ? 'Export the live timetable calendar'
    : 'Export the published timetable calendar';
  const calendarFilename = `vivagrid-${slugifyRoundName(round.name)}.ics`;

  useEffect(() => {
    if (!generateMenuOpen) {return;}
    function onDocClick(event: MouseEvent) {
      if (menuRef.current && !event.composedPath().includes(menuRef.current)) {
        setGenerateMenuOpen(false);
      }
    }
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, [generateMenuOpen]);

  return (
    <>
      {staleReloadNeeded ? (
        <div className={styles.staleBanner} role="alert">
          <span>
            This draft changed in another tab or another timetable went live.
            Reload to see the latest.
          </span>
          <Button variant="secondary" size="compact" onClick={onReload}>
            Reload
          </Button>
        </div>
      ) : null}

      {solvingKind ? (
        <div className={styles.solvingPanel} role="status" aria-live="polite">
          <div>
            <div className={styles.solvingTitle}>
              Solving. {formatElapsedClock(solvingElapsed)} of up to 0:10.
            </div>
            <div className={styles.solvingStage}>
              {solvingElapsed < 2
                ? 'Placing as many students as possible'
                : formatGoalProgress(activeGoal)}
            </div>
          </div>
        </div>
      ) : null}

      {isPreview && timetable ? (
        <div className={styles.previewBanner}>
          <div className={styles.previewTop}>
            <span className={styles.previewTitle}>
              Preview: Timetable {timetable.number} from Timetable{' '}
              {timetable.copied_from}
            </span>
            <div className={styles.previewActions}>
              <Button
                variant="quiet"
                size="compact"
                className={styles.bannerDarkButton}
                disabled={actionBusy}
                onClick={onDiscardDraft}
              >
                Discard preview
              </Button>
              <Button
                variant="primary"
                size="compact"
                disabled={actionBusy || frozenConflictCount > 0}
                onClick={onOpenPublish}
              >
                Publish
              </Button>
            </div>
          </div>

          <div className={styles.previewBottom}>
            <span>
              {timetable.moves.length} of {timetable.bookings.length} bookings
              move.{' '}
              {Math.max(0, timetable.bookings.length - timetable.moves.length)}{' '}
              stay. {timetable.conflicts.length} conflicts.{' '}
              <span
                className={
                  timetable.unscheduled.length > 0 ? styles.previewWarn : undefined
                }
              >
                {timetable.unscheduled.length} unscheduled.
              </span>
            </span>

            <div
              className={styles.filterGroup}
              role="group"
              aria-label="Filter bookings"
            >
              <span className={styles.filterLabel}>Show:</span>
              {(['all', 'moved', 'untouched'] as const).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  className={[
                    styles.filterButton,
                    previewFilter === mode ? styles.filterButtonActive : '',
                  ]
                    .filter(Boolean)
                    .join(' ')}
                  onClick={() => onPreviewFilterChange(mode)}
                >
                  {mode === 'all'
                    ? 'All'
                    : mode === 'moved'
                      ? 'Moved only'
                      : 'Untouched'}
                </button>
              ))}
            </div>
          </div>
        </div>
      ) : null}

      <div className={styles.topBar}>
        <div className={styles.topBarTitle}>
          <h1 className={styles.titleHeading}>
            {timetable ? `Timetable ${timetable.number}` : 'Timetable'}
          </h1>
          {timetable ? (
            <Chip tone={isDraft ? 'draft' : 'published'}>
              {isDraft ? 'Draft' : timetable.is_live ? 'Published' : 'Archived'}
            </Chip>
          ) : null}
          {timetable?.copied_from !== null &&
          timetable?.copied_from !== undefined ? (
            <span className={styles.topBarSub}>
              from Timetable {timetable.copied_from}
              {liveSummary && !timetable.is_live ? `, Timetable ${liveSummary.number} is live` : ''}
            </span>
          ) : null}
          {frozenConflictCount > 0 ? (
            <span className={styles.frozenWarn}>
              {frozenConflictCount}{' '}
              {frozenConflictCount === 1
                ? 'conflict in a frozen booking.'
                : 'conflicts in frozen bookings.'}{' '}
              Move it by hand or take it off before publishing.
            </span>
          ) : null}
        </div>

        <div className={styles.topBarActions}>
          {round.live_timetable_id !== null ? (
            <a
              className={styles.calendarLink}
              href={`/api/rounds/${round.id}/calendar.ics`}
              download={calendarFilename}
              aria-label={exportsLiveTimetable ? 'Export live timetable calendar' : 'Export calendar'}
              title={calendarTitle}
            >
              Export calendar
            </a>
          ) : null}
          <div className={styles.generateGroup} ref={menuRef}>
            <Button
              variant="secondary"
              size="compact"
              className={styles.generateMain}
              busy={solvingKind === 'generate'}
              disabled={Boolean(solvingKind)}
              onClick={() => {
                setGenerateMenuOpen(false);
                onGenerate(activeGoal);
              }}
            >
              Generate
            </Button>
            <Button
              variant="secondary"
              size="compact"
              className={styles.generateToggle}
              aria-label="Choose generation goal"
              aria-expanded={generateMenuOpen}
              disabled={Boolean(solvingKind)}
              onClick={() => setGenerateMenuOpen((prev) => !prev)}
            >
              <ChevronDown size={14} strokeWidth={1.5} aria-hidden="true" />
            </Button>
            {generateMenuOpen ? (
              <div className={styles.generateMenu} role="menu">
                {GOAL_OPTIONS.map((option) => (
                  <button
                    key={option.value}
                    type="button"
                    role="menuitem"
                    className={styles.generateItem}
                    onClick={() => {
                      setGenerateMenuOpen(false);
                      onGenerate(option.value);
                    }}
                  >
                    <span className={styles.generateItemTitle}>
                      {option.label}
                    </span>
                    <span className={styles.generateItemDesc}>
                      {option.description}
                    </span>
                  </button>
                ))}
              </div>
            ) : null}
          </div>

          {timetable ? (
            <Button
              variant="secondary"
              size="compact"
              aria-expanded={whatIfOpen}
              disabled={Boolean(solvingKind)}
              onClick={onToggleWhatIf}
            >
              Repair
            </Button>
          ) : null}

          {isDraft && !isPreview ? (
            <Button
              variant="quiet"
              size="compact"
              disabled={actionBusy}
              onClick={onDiscardDraft}
            >
              Discard
            </Button>
          ) : null}

          {isDraft && !isPreview ? (
            <Button
              variant="primary"
              size="compact"
              disabled={actionBusy || frozenConflictCount > 0}
              onClick={onOpenPublish}
            >
              Publish
            </Button>
          ) : null}
        </div>
      </div>

      {actionError ? (
        <div className={styles.topBar}>
          <ErrorNote error={actionError} />
        </div>
      ) : null}
    </>
  );
}
