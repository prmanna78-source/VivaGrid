'use client';

import { useEffect, useRef, useState } from 'react';
import { OctagonAlert } from 'lucide-react';
import { Chip } from '@/components/ui/Chip';
import styles from './landing.module.css';

interface RepairStep {
  id: number;
  title: string;
  copy: string;
}

const STEPS: Array<RepairStep> = [
  {
    id: 0,
    title: 'Published timetable',
    copy: 'Timetable 3 is live with all 48 vivas placed and zero conflicts. 23CS027 Pooja Mehta and 23CS038 Sneha Pillai both have Dr. Rao as an examiner.',
  },
  {
    id: 1,
    title: 'Dr. Rao becomes unavailable',
    copy: 'Dr. Rao removes Tuesday afternoon through his private link. Nothing moves automatically. Only those two bookings turn red with conflicts.',
  },
  {
    id: 2,
    title: 'Repair preview',
    copy: 'Two bookings move. The other 46 stay put. Pooja Mehta keeps her slot with Dr. Iyer taking Dr. Rao’s seat. Sneha Pillai moves to Lab 2 at 15:30.',
  },
  {
    id: 3,
    title: 'Published again, five notices',
    copy: 'Timetable 4 goes live. Only the five people whose vivas changed receive notices. The remaining 46 students and unaffected examiners hear nothing.',
  },
];

const ROOMS = ['Seminar', 'Lab 2', 'Lab 5'];
const ROWS = ['14:00', '14:30', '15:00', '15:30'];

function RepairTimetableSheet({ step }: { step: number }) {
  const isConflict = step === 1;
  const isPreview = step === 2;
  const isAfter = step >= 2;

  return (
    <div className={styles.pinnedSheet}>
      <div className={styles.pinnedTopBar}>
        <div className={styles.pinnedTitleGroup}>
          <span className={styles.pinnedTitle}>{isAfter ? 'Timetable 4' : 'Timetable 3'}</span>
          <Chip tone={isPreview ? 'draft' : 'published'}>
            {isPreview ? 'Draft' : 'Published'}
          </Chip>
        </div>
        <span className={styles.miniMeta}>Tue 22 Dec, IST</span>
      </div>

      {isConflict ? (
        <div className={`${styles.pinnedBanner} ${styles.pinnedBannerConflict}`}>
          <span>2 conflicts. Dr. Rao is not free from 14:00 to 16:00.</span>
        </div>
      ) : null}

      {isPreview ? (
        <div className={`${styles.pinnedBanner} ${styles.pinnedBannerPreview}`}>
          <span>2 of 48 bookings move. 46 stay. 0 conflicts.</span>
        </div>
      ) : null}

      {step === 3 ? (
        <div className={`${styles.pinnedBanner} ${styles.pinnedBannerNotice}`}>
          <span>5 notices written for affected people. 46 students untouched.</span>
        </div>
      ) : null}

      <div className={styles.miniGrid}>
        <span className={styles.miniHeaderCorner}>IST</span>
        {ROOMS.map((room) => (
          <span key={room} className={styles.miniHeaderCell}>
            {room}
          </span>
        ))}

        {ROWS.map((time) => (
          <div key={time} style={{ display: 'contents' }}>
            <span className={styles.miniTimeCell}>{time}</span>

            {time === '14:30' ? (
              <div
                className={[
                  styles.miniSlotCell,
                  isConflict ? styles.miniCellConflict : '',
                  isPreview ? 'marked' : '',
                ]
                  .filter(Boolean)
                  .join(' ')}
              >
                <span className={styles.miniStudent}>23CS027 Pooja Mehta</span>
                <span className={styles.miniMeta}>{isAfter ? 'Iyer, Roy' : 'Rao, Roy'}</span>
                {isConflict ? (
                  <span className={styles.miniConflictLine}>
                    <OctagonAlert size={12} strokeWidth={1.5} aria-hidden="true" />
                    <span>Dr. Rao not free</span>
                  </span>
                ) : null}
                {isPreview ? (
                  <span className={styles.miniMoveNote}>Examiner: Rao to Iyer</span>
                ) : null}
              </div>
            ) : (
              <div
                className={[styles.miniSlotCell, isPreview ? styles.miniCellQuiet : '']
                  .filter(Boolean)
                  .join(' ')}
              >
                {time === '14:00' ? (
                  <>
                    <span className={styles.miniStudent}>23CS023 Kabir Roy</span>
                    <span className={styles.miniMeta}>Nair, Iyer</span>
                  </>
                ) : time === '15:00' ? (
                  <>
                    <span className={styles.miniStudent}>23CS035 Devika Sen</span>
                    <span className={styles.miniMeta}>Patel, Roy</span>
                  </>
                ) : (
                  <>
                    <span className={styles.miniStudent}>23CS041 Arjun Das</span>
                    <span className={styles.miniMeta}>Kulkarni, Kaur</span>
                  </>
                )}
              </div>
            )}

            {time === '15:30' && isAfter ? (
              <div
                className={[styles.miniSlotCell, isPreview ? 'marked' : '']
                  .filter(Boolean)
                  .join(' ')}
              >
                <span className={styles.miniStudent}>23CS038 Sneha Pillai</span>
                <span className={styles.miniMeta}>Kaur, Nair</span>
                {isPreview ? (
                  <span className={styles.miniMoveNote}>Moved from 15:00, Lab 5</span>
                ) : null}
              </div>
            ) : (
              <div
                className={[styles.miniSlotCell, isPreview ? styles.miniCellQuiet : '']
                  .filter(Boolean)
                  .join(' ')}
              >
                {time === '14:30' ? (
                  <>
                    <span className={styles.miniStudent}>23CS028 Rohan Iyer</span>
                    <span className={styles.miniMeta}>Kulkarni, Patel</span>
                  </>
                ) : time === '15:00' ? (
                  <>
                    <span className={styles.miniStudent}>23CS036 Tara Bose</span>
                    <span className={styles.miniMeta}>Iyer, Chatterjee</span>
                  </>
                ) : null}
              </div>
            )}

            {time === '15:00' ? (
              <div
                className={[
                  styles.miniSlotCell,
                  isConflict ? styles.miniCellConflict : '',
                  isPreview ? styles.miniCellDotted : '',
                  step === 3 ? styles.miniCellQuiet : '',
                ]
                  .filter(Boolean)
                  .join(' ')}
              >
                {step <= 1 ? (
                  <>
                    <span className={styles.miniStudent}>23CS038 Sneha Pillai</span>
                    <span className={styles.miniMeta}>Rao, Nair</span>
                    {isConflict ? (
                      <span className={styles.miniConflictLine}>
                        <OctagonAlert size={12} strokeWidth={1.5} aria-hidden="true" />
                        <span>Dr. Rao not free</span>
                      </span>
                    ) : null}
                  </>
                ) : isPreview ? (
                  <>
                    <span className={`${styles.miniStudent} ${styles.miniStudentStruck}`}>
                      23CS038 Sneha Pillai
                    </span>
                    <span className={styles.miniMeta}>Moved to 15:30, Lab 2</span>
                  </>
                ) : null}
              </div>
            ) : (
              <div
                className={[styles.miniSlotCell, isPreview ? styles.miniCellQuiet : '']
                  .filter(Boolean)
                  .join(' ')}
              >
                {time === '14:00' ? (
                  <>
                    <span className={styles.miniStudent}>23CS024 Mira Patel</span>
                    <span className={styles.miniMeta}>Kaur, Kulkarni</span>
                  </>
                ) : time === '14:30' ? (
                  <>
                    <span className={styles.miniStudent}>23CS029 Nia Verma</span>
                    <span className={styles.miniMeta}>Chatterjee, Nair</span>
                  </>
                ) : (
                  <>
                    <span className={styles.miniStudent}>23CS042 Zoya Khan</span>
                    <span className={styles.miniMeta}>Roy, Patel</span>
                  </>
                )}
              </div>
            )}
          </div>
        ))}
      </div>

      <div className={styles.pinnedFooter}>
        <span>
          {step === 0 && 'Checked after every change. 0 conflicts.'}
          {step === 1 && 'Saved availability removed. Live timetable flagged.'}
          {step === 2 && 'Preference order: room, then examiner, then time.'}
          {step === 3 && 'Notices sent: Pooja, Sneha, Dr. Rao, Dr. Iyer, Dr. Kaur.'}
        </span>
        <span>Example round</span>
      </div>
    </div>
  );
}

export function RepairScrollSection() {
  const trackRef = useRef<HTMLDivElement>(null);
  const [activeStep, setActiveStep] = useState(0);
  const [progress, setProgress] = useState(0.25);

  useEffect(() => {
    let rafId = 0;

    function updateFromScroll() {
      const track = trackRef.current;
      if (!track) {
        return;
      }
      const rect = track.getBoundingClientRect();
      const scrollable = Math.max(1, rect.height - window.innerHeight);
      const raw = Math.min(1, Math.max(0, -rect.top / scrollable));
      const step = Math.min(3, Math.floor(raw * 4));
      setProgress(Math.max(0.08, raw));
      setActiveStep(step);
    }

    function onScroll() {
      if (rafId) {
        return;
      }
      rafId = window.requestAnimationFrame(() => {
        rafId = 0;
        updateFromScroll();
      });
    }

    updateFromScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
      if (rafId) {
        window.cancelAnimationFrame(rafId);
      }
    };
  }, []);

  function jumpToStep(stepIndex: number) {
    setActiveStep(stepIndex);
    setProgress((stepIndex + 1) / 4);
  }

  const current = STEPS[activeStep];

  return (
    <section id="repair">
      <div ref={trackRef} className={styles.repairDesktop}>
        <div className={styles.repairPinnedViewport}>
          <div className={styles.repairProgressTrack} aria-hidden="true">
            <div
              className={styles.repairProgressBar}
              style={{ transform: `scaleX(${progress})` }}
            />
          </div>

          <div className={styles.repairStageInner}>
            <div className={styles.repairStepStage}>
              <p className={styles.repairKicker}>Two bookings move. The other 46 stay put.</p>
              <h2 className={styles.repairStepHeadline}>{current.title}</h2>
              <p className={styles.repairStepProse}>{current.copy}</p>

              <div className={styles.repairStepNav} role="group" aria-label="Repair steps">
                {STEPS.map((step, idx) => (
                  <button
                    key={step.id}
                    type="button"
                    aria-pressed={activeStep === idx}
                    className={[
                      styles.repairNavPill,
                      activeStep === idx ? styles.repairNavPillActive : '',
                    ]
                      .filter(Boolean)
                      .join(' ')}
                    onClick={() => jumpToStep(idx)}
                  >
                    {step.title}
                  </button>
                ))}
              </div>
            </div>

            <RepairTimetableSheet step={activeStep} />
          </div>
        </div>
      </div>

      <div className={styles.repairMobile}>
        <div className={styles.sectionInner}>
          <div className={styles.repairMobileHead}>
            <h2 className={styles.sectionTitle}>Two bookings move. The other 46 stay put.</h2>
            <p className={styles.sectionLead}>
              Follow the same two bookings from the hero, 23CS027 Pooja Mehta and 23CS038 Sneha
              Pillai, through a Tuesday afternoon change.
            </p>
          </div>

          <div className={styles.repairMobileList}>
            {STEPS.map((step, idx) => (
              <div key={step.id} className={styles.repairMobileStep}>
                <h3 className={styles.repairStepHeadline}>{step.title}</h3>
                <p className={styles.repairStepProse}>{step.copy}</p>
                <RepairTimetableSheet step={idx} />
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
