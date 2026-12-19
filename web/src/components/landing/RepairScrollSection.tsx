'use client';

import { useEffect, useRef, useState } from 'react';
import type { KeyboardEvent } from 'react';
import { OctagonAlert } from 'lucide-react';
import styles from './landing.module.css';

interface RepairStep {
  id: number;
  title: string;
  copy: string;
}

const STEPS: Array<RepairStep> = [
  {
    id: 0,
    title: 'Published',
    copy: 'Every student is placed with zero conflicts.',
  },
  {
    id: 1,
    title: 'An examiner is away',
    copy: 'They can’t make it any more, and two bookings were counting on them.',
  },
  {
    id: 2,
    title: 'Only two bookings move',
    copy: 'Those two get a new slot. Everyone else keeps theirs.',
  },
  {
    id: 3,
    title: 'Only they get a notice',
    copy: 'When you publish, notices are written only for people whose booking changed.',
  },
];

const ROOMS = ['Seminar', 'Lab 2', 'Lab 5'];
const ROWS = ['10:30', '11:00', '11:30', '12:00'];

const STATIC_CELLS: Record<string, { student: string; examiners: string }> = {
  '10:30-0': { student: '23CS009 Vikram Joshi', examiners: 'Iyer, Chatterjee' },
  '10:30-2': { student: '23CS010 Meera Menon', examiners: 'Kaur, Roy' },
  '11:00-1': { student: '23CS012 Devika Sen', examiners: 'Patel, Nair' },
  '11:00-2': { student: '23CS013 Kabir Das', examiners: 'Iyer, Kaur' },
  '11:30-0': { student: '23CS014 Tara Bose', examiners: 'Chatterjee, Roy' },
  '11:30-1': { student: '23CS015 Arjun Verma', examiners: 'Nair, Kulkarni' },
  '12:00-0': { student: '23CS017 Ananya Sen', examiners: 'Roy, Kaur' },
  '12:00-2': { student: '23CS018 Kiran Das', examiners: 'Nair, Chatterjee' },
};

function RepairTimetableSheet({ step }: { step: number }) {
  const isConflict = step === 1;
  const isPreview = step === 2;
  const isAfter = step >= 2;

  function renderCell(time: string, roomIdx: number) {
    // Pooja Mehta stays in 11:00 Seminar with a changed examiner
    if (time === '11:00' && roomIdx === 0) {
      return (
        <div
          className={[
            styles.miniSlotCell,
            isConflict ? styles.miniCellConflict : '',
            isPreview ? 'marked' : '',
          ]
            .filter(Boolean)
            .join(' ')}
        >
          <span className={styles.miniStudent}>23CS011 Pooja Mehta</span>
          <span className={styles.miniMeta}>{isAfter ? 'Iyer, Roy' : 'Kulkarni, Roy'}</span>
          {isConflict ? (
            <span className={`${styles.miniStateLabel} ${styles.miniStateConflict}`}>
              <OctagonAlert size={14} strokeWidth={1.5} aria-hidden="true" />
              <span>Conflict</span>
            </span>
          ) : null}
          {isPreview ? <span className={styles.miniStateLabel}>Moved</span> : null}
        </div>
      );
    }

    // Sneha Pillai starts at 11:30 Lab 5 and moves to 12:00 Lab 2
    if (time === '11:30' && roomIdx === 2) {
      return (
        <div
          className={[
            styles.miniSlotCell,
            isConflict ? styles.miniCellConflict : '',
            isPreview ? styles.miniCellDotted : '',
          ]
            .filter(Boolean)
            .join(' ')}
        >
          {step <= 1 ? (
            <>
              <span className={styles.miniStudent}>23CS016 Sneha Pillai</span>
              <span className={styles.miniMeta}>Kulkarni, Iyer</span>
              {isConflict ? (
                <span className={`${styles.miniStateLabel} ${styles.miniStateConflict}`}>
                  <OctagonAlert size={14} strokeWidth={1.5} aria-hidden="true" />
                  <span>Conflict</span>
                </span>
              ) : null}
            </>
          ) : isPreview ? (
            <>
              <span className={`${styles.miniStudent} ${styles.miniStudentStruck}`}>
                23CS016 Sneha Pillai
              </span>
              <span className={`${styles.miniStateLabel} ${styles.miniStateMuted}`}>Moved</span>
            </>
          ) : null}
        </div>
      );
    }

    if (time === '12:00' && roomIdx === 1) {
      return (
        <div className={[styles.miniSlotCell, isPreview ? 'marked' : ''].filter(Boolean).join(' ')}>
          {isAfter ? (
            <>
              <span className={styles.miniStudent}>23CS016 Sneha Pillai</span>
              <span className={styles.miniMeta}>Kaur, Patel</span>
              {isPreview ? <span className={styles.miniStateLabel}>Moved</span> : null}
            </>
          ) : null}
        </div>
      );
    }

    const staticCell = STATIC_CELLS[`${time}-${roomIdx}`];
    if (!staticCell) {
      return <div className={styles.miniSlotCell} />;
    }

    return (
      <div className={[styles.miniSlotCell, isPreview ? styles.miniCellQuiet : ''].filter(Boolean).join(' ')}>
        <span className={styles.miniStudent}>{staticCell.student}</span>
        <span className={styles.miniMeta}>{staticCell.examiners}</span>
      </div>
    );
  }

  return (
    <div className={styles.pinnedSheet}>
      <div className={styles.miniGrid}>
        <span className={styles.miniHeaderCorner}>IST</span>
        {ROOMS.map((room) => (
          <span key={room} className={styles.miniHeaderCell}>
            {room}
          </span>
        ))}

        {ROWS.map((time) => (
          <div key={time} className={styles.miniRow} style={{ display: 'contents' }}>
            <span className={styles.miniTimeCell}>{time}</span>
            {ROOMS.map((room, roomIdx) => (
              <div key={`${time}-${room}`} style={{ display: 'contents' }}>
                {renderCell(time, roomIdx)}
              </div>
            ))}
          </div>
        ))}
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

  function onStageKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    let next: number;
    if (event.key === 'ArrowRight' || event.key === 'ArrowDown') {
      next = Math.min(3, activeStep + 1);
    } else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') {
      next = Math.max(0, activeStep - 1);
    } else {
      return;
    }
    event.preventDefault();
    setActiveStep(next);
    setProgress((next + 1) / 4);
  }

  const current = STEPS[activeStep];

  return (
    <section id="repair">
      <div ref={trackRef} className={styles.repairDesktop}>
        <div
          className={styles.repairPinnedViewport}
          tabIndex={0}
          role="region"
          aria-label="Repair steps, press arrow keys to step through"
          onKeyDown={onStageKeyDown}
        >
          <div className={styles.repairProgressTrack} aria-hidden="true">
            <div
              className={styles.repairProgressBar}
              style={{ transform: `scaleX(${progress})` }}
            />
          </div>

          <div className={styles.repairStageInner}>
            <div className={styles.repairStepStage} aria-live="polite">
              <h2 className={styles.repairStepHeadline}>{current.title}</h2>
              <p className={styles.repairStepProse}>{current.copy}</p>
            </div>

            <RepairTimetableSheet step={activeStep} />
          </div>
        </div>
      </div>

      <div className={styles.repairMobile}>
        <div className={styles.sectionInner}>
          <div className={styles.repairMobileHead}>
            <h2 className={styles.sectionTitle}>Repair a timetable</h2>
            <p className={styles.sectionLead}>
              Mark someone as away, and only the bookings that clash will move.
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
