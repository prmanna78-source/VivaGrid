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
    copy: 'The repair moves two bookings and keeps 46 where they stand. Pooja Mehta keeps her slot with Dr. Iyer taking Dr. Rao’s seat; Sneha Pillai moves to Lab 2 at 15:30.',
  },
  {
    id: 3,
    title: 'Published again, five notices',
    copy: 'Timetable 4 goes live. Only the five people whose vivas changed receive notices. The remaining 46 students and unaffected examiners are left undisturbed.',
  },
];

const ROOMS = ['Seminar', 'Lab 2', 'Lab 5'];
const ROWS = ['14:00', '14:30', '15:00', '15:30'];

export function RepairScrollSection() {
  const [activeStep, setActiveStep] = useState(0);
  const stepRefs = useRef<Array<HTMLButtonElement | null>>([]);

  useEffect(() => {
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            const idx = Number(entry.target.getAttribute('data-step'));
            if (!Number.isNaN(idx)) {
              setActiveStep(idx);
            }
          }
        }
      },
      { rootMargin: '-35% 0px -45% 0px', threshold: 0.1 },
    );

    for (const el of stepRefs.current) {
      if (el) {
        observer.observe(el);
      }
    }
    return () => observer.disconnect();
  }, []);

  const isPreview = activeStep === 2;
  const isConflict = activeStep === 1;
  const isAfter = activeStep >= 2;

  return (
    <section id="repair" className={styles.sectionSheet}>
      <div className={styles.sectionInner}>
        <div className={styles.sectionHead}>
          <h2 className={styles.sectionTitle}>One booking moves. The rest stay still.</h2>
          <p className={styles.sectionLead}>
            Follow the same two bookings from the hero — 23CS027 Pooja Mehta and 23CS038 Sneha
            Pillai — through a Tuesday afternoon change.
          </p>
        </div>

        <div className={styles.repairLayout}>
          <div className={styles.repairSteps}>
            {STEPS.map((step, index) => {
              const active = activeStep === index;
              return (
                <button
                  key={step.id}
                  ref={(el) => {
                    stepRefs.current[index] = el;
                  }}
                  type="button"
                  data-step={index}
                  aria-current={active ? 'step' : undefined}
                  className={[
                    styles.repairStepBtn,
                    active ? styles.repairStepActive : '',
                  ]
                    .filter(Boolean)
                    .join(' ')}
                  onClick={() => setActiveStep(index)}
                >
                  <span className={styles.repairStepNum}>0{index + 1}</span>
                  <span className={styles.repairStepTitle}>{step.title}</span>
                  <span className={styles.repairStepCopy}>{step.copy}</span>
                </button>
              );
            })}
          </div>

          <div className={styles.repairPinnedWrap}>
            <div className={styles.pinnedSheet}>
              <div className={styles.pinnedTopBar}>
                <div className={styles.pinnedTitleGroup}>
                  <span className={styles.pinnedTitle}>
                    {isAfter ? 'Timetable 4' : 'Timetable 3'}
                  </span>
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

              {activeStep === 3 ? (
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

                    {/* Seminar */}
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
                        <span className={styles.miniMeta}>
                          {isAfter ? 'Iyer, Roy' : 'Rao, Roy'}
                        </span>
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
                        className={[
                          styles.miniSlotCell,
                          isPreview ? styles.miniCellQuiet : '',
                        ]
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

                    {/* Lab 2 */}
                    {time === '15:30' && isAfter ? (
                      <div
                        className={[
                          styles.miniSlotCell,
                          isPreview ? 'marked' : '',
                        ]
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
                        className={[
                          styles.miniSlotCell,
                          isPreview ? styles.miniCellQuiet : '',
                        ]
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

                    {/* Lab 5 */}
                    {time === '15:00' ? (
                      <div
                        className={[
                          styles.miniSlotCell,
                          isConflict ? styles.miniCellConflict : '',
                          isPreview ? styles.miniCellDotted : '',
                          activeStep === 3 ? styles.miniCellQuiet : '',
                        ]
                          .filter(Boolean)
                          .join(' ')}
                      >
                        {activeStep <= 1 ? (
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
                        className={[
                          styles.miniSlotCell,
                          isPreview ? styles.miniCellQuiet : '',
                        ]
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
                  {activeStep === 0 && 'Checked after every change. 0 conflicts.'}
                  {activeStep === 1 && 'Saved availability removed; live timetable flagged.'}
                  {activeStep === 2 && 'Preference order: room, then examiner, then time.'}
                  {activeStep === 3 && 'Notices sent: Pooja, Sneha, Dr. Rao, Dr. Iyer, Dr. Kaur.'}
                </span>
                <span>Example round</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
