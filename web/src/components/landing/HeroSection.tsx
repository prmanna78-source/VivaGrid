'use client';

import { useEffect, useRef, useState } from 'react';
import type { PointerEvent } from 'react';
import { DemoButton } from '@/components/site/DemoButton';
import { Button } from '@/components/ui/Button';
import styles from './hero.module.css';

interface HeroCell {
  slotIdx: number;
  roomIdx: number;
  code?: string;
  examiners?: string;
  movedVariant?: 'A' | 'B';
}

const ROOMS = ['Seminar', 'Lab 2', 'Lab 5', 'Room 301'];
const SLOTS = [
  '09:00',
  '09:30',
  '10:00',
  '10:30',
  '11:00',
  '11:30',
  '12:00',
  '14:00',
  '14:30',
  '15:00',
  '15:30',
  '16:00',
  '16:30',
];

const STUDENT_EXAMINERS = [
  'Nair, Iyer',
  'Kulkarni, Roy',
  'Patel, Nair',
  'Roy, Kaur',
  'Iyer, Kulkarni',
  'Chatterjee, Roy',
  'Kaur, Nair',
  'Patel, Iyer',
];

// 13 slots x 4 rooms = 52 cells. 48 bookings + 4 empty cells (including 2 targets for the moved blocks).
const EMPTY_POSITIONS = new Set(['7-1', '10-1', '2-3', '11-2']);

function buildHeroGrid(): Array<HeroCell> {
  const cells: Array<HeroCell> = [];
  let studentNum = 1;
  for (let s = 0; s < SLOTS.length; s += 1) {
    for (let r = 0; r < ROOMS.length; r += 1) {
      const key = `${s}-${r}`;
      if (EMPTY_POSITIONS.has(key)) {
        cells.push({ slotIdx: s, roomIdx: r });
        continue;
      }
      if (s === 8 && r === 0) {
        cells.push({
          slotIdx: s,
          roomIdx: r,
          code: '23CS027',
          examiners: 'Rao, Roy',
          movedVariant: 'A',
        });
        studentNum += 1;
        continue;
      }
      if (s === 9 && r === 2) {
        cells.push({
          slotIdx: s,
          roomIdx: r,
          code: '23CS038',
          examiners: 'Rao, Nair',
          movedVariant: 'B',
        });
        studentNum += 1;
        continue;
      }
      const padded = String(studentNum).padStart(3, '0');
      cells.push({
        slotIdx: s,
        roomIdx: r,
        code: `23CS${padded}`,
        examiners: STUDENT_EXAMINERS[studentNum % STUDENT_EXAMINERS.length],
      });
      studentNum += 1;
    }
  }
  return cells;
}

const HERO_CELLS = buildHeroGrid();

export function HeroSection() {
  const [raoOut, setRaoOut] = useState(false);
  const [hasInteracted, setHasInteracted] = useState(false);
  const viewportRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduced || hasInteracted) {
      return;
    }
    const timer = window.setTimeout(() => {
      setRaoOut(true);
    }, 1500);
    return () => window.clearTimeout(timer);
  }, [hasInteracted]);

  function handlePointerMove(event: PointerEvent<HTMLDivElement>) {
    const el = viewportRef.current;
    if (!el) {
      return;
    }
    const rect = el.getBoundingClientRect();
    const nx = (event.clientX - rect.left) / rect.width - 0.5;
    const ny = (event.clientY - rect.top) / rect.height - 0.5;
    el.style.setProperty('--tilt-x', `${(nx * 7).toFixed(2)}deg`);
    el.style.setProperty('--tilt-y', `${(-ny * 7).toFixed(2)}deg`);
  }

  function handlePointerLeave() {
    const el = viewportRef.current;
    if (!el) {
      return;
    }
    el.style.setProperty('--tilt-x', '0deg');
    el.style.setProperty('--tilt-y', '0deg');
  }

  function toggleRao() {
    setHasInteracted(true);
    setRaoOut((current) => !current);
  }

  return (
    <section className={styles.heroSection}>
      <div className={styles.heroInner}>
        <div className={styles.heroCopy}>
          <h1 className={styles.headline}>
            <span className={styles.headlineLineOne}>Dr. Rao is out.</span>
            <span className={styles.headlineLineTwo}>Two vivas move.</span>
          </h1>
          <p className={styles.lead}>
            VivaGrid places every student with two examiners and a room, explains anyone it cannot
            place, and repairs the timetable by moving as few bookings as it can.
          </p>
          <div className={styles.heroActions}>
            <DemoButton size="large" inlineStatus />
          </div>
        </div>

        <div className={styles.stageColumn}>
          <div className={styles.stageControls}>
            <div className={styles.stageMeta}>
              <span className={styles.stageLabel}>Example round</span>
              <span className={styles.stageStatus}>
                {raoOut ? '2 of 48 moved. 46 stay.' : '48 of 48 placed'}
              </span>
            </div>
            <Button variant="secondary" size="compact" onClick={toggleRao}>
              {raoOut ? 'Put it back' : 'Make Dr. Rao unavailable'}
            </Button>
          </div>

          <div
            ref={viewportRef}
            className={styles.stageViewport}
            onPointerMove={handlePointerMove}
            onPointerLeave={handlePointerLeave}
          >
            <div className={styles.boardPlane} aria-label="Example 3D timetable showing 48 bookings">
              <div className={styles.boardHeader}>
                <span>IST</span>
                {ROOMS.map((room) => (
                  <span key={room}>{room}</span>
                ))}
              </div>
              <div className={styles.boardRooms}>
                {SLOTS.map((slot, slotIdx) => (
                  <div key={slot} className={styles.boardRow}>
                    <span className={styles.slotLabel}>{slot}</span>
                    {ROOMS.map((room, roomIdx) => {
                      const cell = HERO_CELLS[slotIdx * ROOMS.length + roomIdx];
                      const isAffected = Boolean(cell.movedVariant);
                      const isMoved = raoOut && isAffected;
                      const movedClass =
                        isMoved && cell.movedVariant === 'A'
                          ? styles.blockMovedA
                          : isMoved && cell.movedVariant === 'B'
                            ? styles.blockMovedB
                            : '';

                      return (
                        <div
                          key={`${slot}-${room}`}
                          className={[
                            styles.slotSocket,
                            isMoved ? styles.slotSocketDotted : '',
                          ]
                            .filter(Boolean)
                            .join(' ')}
                        >
                          {isMoved && cell.code ? (
                            <span className={styles.socketNote}>{cell.code}</span>
                          ) : null}

                          {cell.code ? (
                            <div
                              className={[
                                styles.block,
                                isMoved ? styles.blockMoved : '',
                                movedClass,
                              ]
                                .filter(Boolean)
                                .join(' ')}
                            >
                              <div className={styles.blockFaceFront} aria-hidden="true" />
                              <div className={styles.blockFaceLeft} aria-hidden="true" />
                              <div className={styles.blockFaceRight} aria-hidden="true" />
                              <div className={styles.blockFaceBack} aria-hidden="true" />
                              <div className={styles.blockFaceTop}>
                                <span className={styles.blockCode}>{cell.code}</span>
                                <span className={styles.blockExaminers}>
                                  {isMoved
                                    ? cell.movedVariant === 'A'
                                      ? 'Iyer, Roy'
                                      : 'Kaur, Nair'
                                    : cell.examiners}
                                </span>
                              </div>
                            </div>
                          ) : null}
                        </div>
                      );
                    })}
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
