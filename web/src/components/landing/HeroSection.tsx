'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { PointerEvent } from 'react';
import { DemoButton } from '@/components/site/DemoButton';
import styles from './hero.module.css';

interface HeroCell {
  slotIdx: number;
  roomIdx: number;
  student?: string;
  examiners?: string;
  movedVariant?: 'A' | 'B';
}

interface BlockAnim {
  z: number;
  floatPhase: number;
  floatBlend: number;
  raiseEl: HTMLDivElement | null;
  shadowEl: HTMLDivElement | null;
  slotEl: HTMLDivElement | null;
}

type LoopStage = 'calm' | 'toMoved' | 'holdMoved' | 'toCalm';

const ROOMS = ['Seminar', 'Lab 2', 'Lab 5'];
const SLOTS = ['09:00', '09:30', '10:00', '10:30', '11:00', '11:30', '12:00', '14:00'];

const BOOKINGS: Record<string, { student: string; examiners: string; movedVariant?: 'A' | 'B' }> = {
  '0-0': { student: '23CS001 Aarav Sharma', examiners: 'Nair, Iyer' },
  '0-1': { student: '23CS002 Diya Nair', examiners: 'Kulkarni, Roy' },
  '0-2': { student: '23CS003 Rohan Kulkarni', examiners: 'Patel, Kaur' },
  '1-0': { student: '23CS004 Ishita Banerjee', examiners: 'Iyer, Roy' },
  '1-1': { student: '23CS005 Karthik Reddy', examiners: 'Chatterjee, Nair' },
  '1-2': { student: '23CS006 Simran Gill', examiners: 'Kulkarni, Patel' },
  '2-0': { student: '23CS007 Aditya Iyer', examiners: 'Roy, Kaur' },
  '2-1': { student: '23CS008 Zoya Khan', examiners: 'Nair, Patel' },
  '3-0': { student: '23CS009 Vikram Joshi', examiners: 'Iyer, Chatterjee' },
  '3-2': { student: '23CS010 Meera Menon', examiners: 'Kaur, Roy' },
  '4-0': { student: '23CS011 Pooja Mehta', examiners: 'Kulkarni, Roy', movedVariant: 'A' },
  '4-1': { student: '23CS012 Devika Sen', examiners: 'Patel, Nair' },
  '4-2': { student: '23CS013 Kabir Das', examiners: 'Iyer, Kaur' },
  '5-0': { student: '23CS014 Tara Bose', examiners: 'Chatterjee, Roy' },
  '5-1': { student: '23CS015 Arjun Verma', examiners: 'Nair, Kulkarni' },
  '5-2': { student: '23CS016 Sneha Pillai', examiners: 'Patel, Iyer', movedVariant: 'B' },
  '6-0': { student: '23CS017 Ananya Sen', examiners: 'Roy, Kaur' },
  '6-2': { student: '23CS018 Kiran Das', examiners: 'Nair, Chatterjee' },
  '7-0': { student: '23CS019 Nia Verma', examiners: 'Iyer, Patel' },
  '7-1': { student: '23CS020 Mira Patel', examiners: 'Kulkarni, Kaur' },
  '7-2': { student: '23CS021 Omkar Desai', examiners: 'Roy, Nair' },
};

const RX_DEG = 40;
const RZ_DEG = -11;
const PERSPECTIVE_PX = 3200;
const BLOCK_MAX_Z = 26 + 44;
const SAFE_MARGIN_PX = 34;
const RISE_HEIGHT = 28;
const FLOAT_AMP = 2;
const FLOAT_PERIOD_S = 4;
const SWITCH_DEBOUNCE_MS = 60;

const MOVE_DURATION_S = 1.6;
const INITIAL_CALM_S = 1.5;
const HOLD_MOVED_S = 5.0;
const HOLD_CALM_S = 3.0;
const POINTER_RESUME_WAIT_S = 1.0;

const COL_STEP_PX = 214.6;
const ROW_STEP_PX = 84;

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

function buildHeroGrid(): Array<HeroCell> {
  const cells: Array<HeroCell> = [];
  for (let s = 0; s < SLOTS.length; s += 1) {
    for (let r = 0; r < ROOMS.length; r += 1) {
      const booking = BOOKINGS[`${s}-${r}`];
      cells.push({
        slotIdx: s,
        roomIdx: r,
        student: booking?.student,
        examiners: booking?.examiners,
        movedVariant: booking?.movedVariant,
      });
    }
  }
  return cells;
}

const HERO_CELLS = buildHeroGrid();

function projectBounds(
  boardW: number,
  boardH: number,
  scale: number,
): { minX: number; maxX: number; minY: number; maxY: number } {
  const rx = (RX_DEG * Math.PI) / 180;
  const rz = (RZ_DEG * Math.PI) / 180;
  const cosX = Math.cos(rx);
  const sinX = Math.sin(rx);
  const cosZ = Math.cos(rz);
  const sinZ = Math.sin(rz);

  const xs = [-boardW / 2, boardW / 2];
  const ys = [-boardH / 2, boardH / 2];
  const zs = [0, BLOCK_MAX_Z];

  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;

  for (const x of xs) {
    for (const y of ys) {
      for (const z of zs) {
        const sx = x * scale;
        const sy = y * scale;
        const sz = z * scale;
        const x1 = sx * cosZ - sy * sinZ;
        const y1 = sx * sinZ + sy * cosZ;
        const yCam = y1 * cosX - sz * sinX;
        const zCam = y1 * sinX + sz * cosX;
        const persp = PERSPECTIVE_PX / Math.max(400, PERSPECTIVE_PX - zCam);
        const px = x1 * persp;
        const py = yCam * persp;
        minX = Math.min(minX, px);
        maxX = Math.max(maxX, px);
        minY = Math.min(minY, py);
        maxY = Math.max(maxY, py);
      }
    }
  }

  maxY += 16 * scale;
  return { minX, maxX, minY, maxY };
}

function fitBoardScale(
  availW: number,
  availH: number,
  boardW: number,
  boardH: number,
): { scale: number; ox: number; oy: number; projectedH: number } {
  const usableW = Math.max(120, availW - SAFE_MARGIN_PX * 2);
  const isNarrow = availW < 640;
  const usableH = isNarrow ? Infinity : Math.max(120, availH - SAFE_MARGIN_PX * 2);

  let low = 0.2;
  let high = 1.6;
  for (let i = 0; i < 20; i += 1) {
    const mid = (low + high) / 2;
    const box = projectBounds(boardW, boardH, mid);
    const width = box.maxX - box.minX;
    const height = box.maxY - box.minY;
    if (width <= usableW && height <= usableH) {
      low = mid;
    } else {
      high = mid;
    }
  }

  const finalBox = projectBounds(boardW, boardH, low);
  return {
    scale: low,
    ox: -(finalBox.minX + finalBox.maxX) / 2,
    oy: -(finalBox.minY + finalBox.maxY) / 2,
    projectedH: finalBox.maxY - finalBox.minY + SAFE_MARGIN_PX * 2,
  };
}

function blockAtSocket(slotIdx: number, roomIdx: number, isMoved: boolean): string | null {
  if (isMoved) {
    if (slotIdx === 4 && roomIdx === 0) {
      return null;
    }
    if (slotIdx === 5 && roomIdx === 2) {
      return null;
    }
    if (slotIdx === 3 && roomIdx === 1) {
      return '4-0';
    }
    if (slotIdx === 6 && roomIdx === 1) {
      return '5-2';
    }
  }
  const cell = HERO_CELLS[slotIdx * ROOMS.length + roomIdx];
  return cell?.student ? `${slotIdx}-${roomIdx}` : null;
}

export function HeroSection() {
  const [movedVisual, setMovedVisual] = useState(false);
  const [userPaused, setUserPaused] = useState(false);

  const sectionRef = useRef<HTMLElement>(null);
  const viewportRef = useRef<HTMLDivElement>(null);
  const boardRef = useRef<HTMLDivElement>(null);

  const touchTimerRef = useRef<number | null>(null);
  const switchTimerRef = useRef<number | null>(null);
  const reducedMotionRef = useRef(false);
  const movedRef = useRef(false);
  const pointerOnBoardRef = useRef(false);
  const pointerLeftAtRef = useRef(0);
  const inViewRef = useRef(true);
  const tabVisibleRef = useRef(true);
  const userPausedRef = useRef(false);

  const animMapRef = useRef<Map<string, BlockAnim>>(new Map());
  const activeKeyRef = useRef<string | null>(null);
  const rafIdRef = useRef(0);
  const lastTimeRef = useRef(0);

  const loopStateRef = useRef<{
    stage: LoopStage;
    elapsed: number;
    holdTarget: number;
    u: number;
  }>({
    stage: 'calm',
    elapsed: 0,
    holdTarget: INITIAL_CALM_S,
    u: 0,
  });

  const applyMoveTransforms = useCallback((u: number) => {
    const travelT = smoothstep(0.14, 0.86, u);
    const liftZ = 42 * Math.sin(Math.PI * u);
    const orangePct = smoothstep(0.12, 0.72, u) * 100;

    const animA = animMapRef.current.get('4-0');
    if (animA?.slotEl) {
      animA.slotEl.style.setProperty('--move-x', `${(COL_STEP_PX * travelT).toFixed(2)}px`);
      animA.slotEl.style.setProperty('--move-y', `${(-ROW_STEP_PX * travelT).toFixed(2)}px`);
      animA.slotEl.style.setProperty('--move-z', `${liftZ.toFixed(2)}px`);
      animA.slotEl.style.setProperty('--orange-pct', `${orangePct.toFixed(1)}%`);
    }

    const animB = animMapRef.current.get('5-2');
    if (animB?.slotEl) {
      const uB = Math.min(1, Math.max(0, u));
      const travelB = smoothstep(0.18, 0.9, uB);
      const liftB = 42 * Math.sin(Math.PI * uB);
      const orangeB = smoothstep(0.16, 0.76, uB) * 100;
      animB.slotEl.style.setProperty('--move-x', `${(-COL_STEP_PX * travelB).toFixed(2)}px`);
      animB.slotEl.style.setProperty('--move-y', `${(ROW_STEP_PX * travelB).toFixed(2)}px`);
      animB.slotEl.style.setProperty('--move-z', `${liftB.toFixed(2)}px`);
      animB.slotEl.style.setProperty('--orange-pct', `${orangeB.toFixed(1)}%`);
    }

    const isMovedNow = u >= 0.45;
    if (movedRef.current !== isMovedNow) {
      movedRef.current = isMovedNow;
      setMovedVisual(isMovedNow);
    }
  }, []);

  const tick = useCallback(
    function tick(now: number) {
      rafIdRef.current = 0;
      const dt = lastTimeRef.current
        ? Math.min(0.05, (now - lastTimeRef.current) / 1000)
        : 1 / 60;
      lastTimeRef.current = now;

      const loopAllowed =
        !reducedMotionRef.current &&
        !userPausedRef.current &&
        inViewRef.current &&
        tabVisibleRef.current;

      const ls = loopStateRef.current;
      let hoverActiveOrSettling = activeKeyRef.current !== null;

      if (loopAllowed) {
        const pointerClear =
          !pointerOnBoardRef.current &&
          (pointerLeftAtRef.current === 0 ||
            now - pointerLeftAtRef.current >= POINTER_RESUME_WAIT_S * 1000);

        if (ls.stage === 'calm') {
          if (pointerClear) {
            ls.elapsed += dt;
            if (ls.elapsed >= ls.holdTarget) {
              ls.stage = 'toMoved';
              ls.elapsed = 0;
            }
          }
        } else if (ls.stage === 'toMoved') {
          ls.elapsed += dt;
          ls.u = Math.min(1, ls.elapsed / MOVE_DURATION_S);
          applyMoveTransforms(ls.u);
          if (ls.u >= 1) {
            ls.stage = 'holdMoved';
            ls.elapsed = 0;
            ls.holdTarget = HOLD_MOVED_S;
          }
        } else if (ls.stage === 'holdMoved') {
          if (pointerClear) {
            ls.elapsed += dt;
            if (ls.elapsed >= ls.holdTarget) {
              ls.stage = 'toCalm';
              ls.elapsed = 0;
            }
          }
        } else if (ls.stage === 'toCalm') {
          ls.elapsed += dt;
          ls.u = Math.max(0, 1 - ls.elapsed / MOVE_DURATION_S);
          applyMoveTransforms(ls.u);
          if (ls.u <= 0) {
            ls.stage = 'calm';
            ls.elapsed = 0;
            ls.holdTarget = HOLD_CALM_S;
          }
        }
      }

      // Single-block hover rise/float/sink
      const activeKey = activeKeyRef.current;
      const riseFactor = 1 - Math.exp(-dt / 0.19);
      const sinkFactor = 1 - Math.exp(-dt / 0.29);

      for (const [key, anim] of animMapRef.current.entries()) {
        const isTarget = key === activeKey;
        if (isTarget) {
          anim.z += (RISE_HEIGHT - anim.z) * riseFactor;
          if (anim.z > RISE_HEIGHT - 1.2) {
            anim.floatBlend = Math.min(1, anim.floatBlend + dt * 1.4);
            anim.floatPhase =
              (anim.floatPhase + (2 * Math.PI * dt) / FLOAT_PERIOD_S) % (2 * Math.PI);
          }
        } else {
          anim.floatBlend = Math.max(0, anim.floatBlend - dt * 2.5);
          anim.z += (0 - anim.z) * sinkFactor;
          if (anim.z < 0.04) {
            anim.z = 0;
            anim.floatPhase = 0;
            anim.floatBlend = 0;
          } else {
            hoverActiveOrSettling = true;
          }
        }

        const floatOffset = anim.floatBlend * FLOAT_AMP * (1 - Math.cos(anim.floatPhase));
        const totalZ = anim.z + floatOffset;
        const alpha = Math.min(1, totalZ / RISE_HEIGHT) * 0.9;

        if (anim.raiseEl) {
          anim.raiseEl.style.setProperty('--raise', `${totalZ.toFixed(2)}px`);
        }
        if (anim.shadowEl) {
          anim.shadowEl.style.setProperty('--raise', `${totalZ.toFixed(2)}px`);
          anim.shadowEl.style.setProperty('--shadow-alpha', alpha.toFixed(3));
        }
      }

      if (loopAllowed || hoverActiveOrSettling) {
        rafIdRef.current = window.requestAnimationFrame(tick);
      } else {
        lastTimeRef.current = 0;
      }
    },
    [applyMoveTransforms],
  );

  const ensureLoop = useCallback(() => {
    if (reducedMotionRef.current || rafIdRef.current) {
      return;
    }
    lastTimeRef.current = performance.now();
    rafIdRef.current = window.requestAnimationFrame(tick);
  }, [tick]);

  useEffect(() => {
    reducedMotionRef.current = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reducedMotionRef.current) {
      loopStateRef.current.u = 1;
      loopStateRef.current.stage = 'holdMoved';
      applyMoveTransforms(1);
      return;
    }

    ensureLoop();

    const section = sectionRef.current;
    let observer: IntersectionObserver | null = null;
    if (section) {
      observer = new IntersectionObserver(
        (entries) => {
          const entry = entries[0];
          if (!entry) {
            return;
          }
          inViewRef.current = entry.isIntersecting;
          if (entry.isIntersecting) {
            ensureLoop();
          }
        },
        { threshold: 0.05 },
      );
      observer.observe(section);
    }

    function onVisibilityChange() {
      tabVisibleRef.current = !document.hidden;
      if (tabVisibleRef.current) {
        ensureLoop();
      }
    }

    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      observer?.disconnect();
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [applyMoveTransforms, ensureLoop]);

  useEffect(() => {
    const vp = viewportRef.current;
    const board = boardRef.current;
    if (!vp || !board) {
      return;
    }

    function updateScale() {
      if (!vp || !board) {
        return;
      }
      const vw = vp.clientWidth;
      const vh = vp.clientHeight;
      const bw = board.offsetWidth || 740;
      const bh = board.offsetHeight || 762;
      const { scale, ox, oy, projectedH } = fitBoardScale(vw, vh, bw, bh);
      vp.style.setProperty('--board-scale', scale.toFixed(4));
      vp.style.setProperty('--board-ox', `${ox.toFixed(1)}px`);
      vp.style.setProperty('--board-oy', `${oy.toFixed(1)}px`);
      if (window.innerWidth <= 1080) {
        vp.style.setProperty('--mobile-stage-h', `${Math.ceil(projectedH)}px`);
      }
    }

    updateScale();
    const observer = new ResizeObserver(updateScale);
    observer.observe(vp);
    observer.observe(board);
    return () => observer.disconnect();
  }, []);

  const scheduleActiveBlock = useCallback(
    (nextKey: string | null) => {
      if (switchTimerRef.current !== null) {
        window.clearTimeout(switchTimerRef.current);
        switchTimerRef.current = null;
      }
      if (nextKey === activeKeyRef.current) {
        return;
      }
      switchTimerRef.current = window.setTimeout(() => {
        switchTimerRef.current = null;
        if (activeKeyRef.current !== nextKey) {
          activeKeyRef.current = nextKey;
          ensureLoop();
        }
      }, SWITCH_DEBOUNCE_MS);
    },
    [ensureLoop],
  );

  useEffect(() => {
    return () => {
      if (rafIdRef.current) {
        window.cancelAnimationFrame(rafIdRef.current);
        rafIdRef.current = 0;
      }
      if (switchTimerRef.current !== null) {
        window.clearTimeout(switchTimerRef.current);
      }
      if (touchTimerRef.current !== null) {
        window.clearTimeout(touchTimerRef.current);
      }
    };
  }, []);

  function handleLayerEnter(event: PointerEvent<HTMLDivElement>) {
    if (event.pointerType === 'touch') {
      return;
    }
    pointerOnBoardRef.current = true;
  }

  function handleCellEnter(slotIdx: number, roomIdx: number, event: PointerEvent<HTMLDivElement>) {
    if (event.pointerType === 'touch' || reducedMotionRef.current) {
      return;
    }
    pointerOnBoardRef.current = true;
    const key = blockAtSocket(slotIdx, roomIdx, movedRef.current);
    scheduleActiveBlock(key);
  }

  function handleLayerLeave(event: PointerEvent<HTMLDivElement>) {
    if (event.pointerType === 'touch') {
      return;
    }
    pointerOnBoardRef.current = false;
    pointerLeftAtRef.current = performance.now();
    scheduleActiveBlock(null);
    ensureLoop();
  }

  function handleCellPointerDown(
    slotIdx: number,
    roomIdx: number,
    event: PointerEvent<HTMLDivElement>,
  ) {
    if (event.pointerType !== 'touch' || reducedMotionRef.current) {
      return;
    }
    const key = blockAtSocket(slotIdx, roomIdx, movedRef.current);
    if (!key) {
      return;
    }
    if (touchTimerRef.current !== null) {
      window.clearTimeout(touchTimerRef.current);
    }
    if (switchTimerRef.current !== null) {
      window.clearTimeout(switchTimerRef.current);
      switchTimerRef.current = null;
    }
    activeKeyRef.current = key;
    ensureLoop();
    touchTimerRef.current = window.setTimeout(() => {
      activeKeyRef.current = null;
      touchTimerRef.current = null;
      ensureLoop();
    }, 760);
  }

  function togglePause() {
    setUserPaused((prev) => {
      const next = !prev;
      userPausedRef.current = next;
      if (!next) {
        ensureLoop();
      }
      return next;
    });
  }

  return (
    <section ref={sectionRef} className={styles.heroSection}>
      <div className={styles.heroInner}>
        <div className={styles.heroCopy}>
          <h1 className={styles.headline}>
            <span className={styles.headlineLineOne}>Viva timetables</span>
            <span className={styles.headlineLineTwo}>that hold up.</span>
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
          <button
            type="button"
            className={styles.pauseButton}
            aria-pressed={userPaused}
            onClick={togglePause}
          >
            {userPaused ? 'Resume timetable animation' : 'Pause timetable animation'}
          </button>

          <div ref={viewportRef} className={styles.stageViewport}>
            <div
              ref={boardRef}
              className={styles.boardPlane}
              aria-label="Timetable grid showing 21 bookings with two moved blocks"
            >
              <div className={styles.boardHeader}>
                <span>IST</span>
                {ROOMS.map((room) => (
                  <span key={room}>{room}</span>
                ))}
              </div>

              <div className={styles.boardGridWrap}>
                <div className={styles.boardRooms}>
                  {SLOTS.map((slot, slotIdx) => (
                    <div key={slot} className={styles.boardRow}>
                      <span className={styles.slotLabel}>{slot}</span>
                      {ROOMS.map((room, roomIdx) => {
                        const cellIndex = slotIdx * ROOMS.length + roomIdx;
                        const cell = HERO_CELLS[cellIndex];
                        const blockKey = `${slotIdx}-${roomIdx}`;
                        const isAffected = Boolean(cell.movedVariant);
                        const isMoved = movedVisual && isAffected;

                        return (
                          <div
                            key={`${slot}-${room}`}
                            data-socket={blockKey}
                            className={[
                              styles.slotSocket,
                              isMoved ? styles.slotSocketDotted : '',
                            ]
                              .filter(Boolean)
                              .join(' ')}
                          >
                            {isMoved && cell.student ? (
                              <span className={styles.socketNote}>{cell.student}</span>
                            ) : null}

                            {cell.student ? (
                              <div
                                ref={(el) => {
                                  const entry = animMapRef.current.get(blockKey);
                                  if (el) {
                                    if (entry) {
                                      entry.slotEl = el;
                                    } else {
                                      animMapRef.current.set(blockKey, {
                                        z: 0,
                                        floatPhase: 0,
                                        floatBlend: 0,
                                        raiseEl: null,
                                        shadowEl: null,
                                        slotEl: el,
                                      });
                                    }
                                  }
                                }}
                                data-block={blockKey}
                                className={[
                                  styles.blockSlotTransform,
                                  isMoved ? styles.blockMoved : '',
                                ]
                                  .filter(Boolean)
                                  .join(' ')}
                              >
                                <div
                                  ref={(el) => {
                                    const entry = animMapRef.current.get(blockKey);
                                    if (el) {
                                      if (entry) {
                                        entry.shadowEl = el;
                                      } else {
                                        animMapRef.current.set(blockKey, {
                                          z: 0,
                                          floatPhase: 0,
                                          floatBlend: 0,
                                          raiseEl: null,
                                          shadowEl: el,
                                          slotEl: null,
                                        });
                                      }
                                    }
                                  }}
                                  className={styles.blockShadow}
                                  aria-hidden="true"
                                />
                                <div
                                  ref={(el) => {
                                    const entry = animMapRef.current.get(blockKey);
                                    if (el) {
                                      if (entry) {
                                        entry.raiseEl = el;
                                      } else {
                                        animMapRef.current.set(blockKey, {
                                          z: 0,
                                          floatPhase: 0,
                                          floatBlend: 0,
                                          raiseEl: el,
                                          shadowEl: null,
                                          slotEl: null,
                                        });
                                      }
                                    } else {
                                      animMapRef.current.delete(blockKey);
                                    }
                                  }}
                                  className={styles.blockRaiseWrap}
                                >
                                  <div className={styles.blockFaceFront} aria-hidden="true" />
                                  <div className={styles.blockFaceLeft} aria-hidden="true" />
                                  <div className={styles.blockFaceRight} aria-hidden="true" />
                                  <div className={styles.blockFaceBack} aria-hidden="true" />
                                  <div className={styles.blockFaceTop}>
                                    <span className={styles.blockStudent}>{cell.student}</span>
                                    <span className={styles.blockExaminers}>
                                      {isMoved
                                        ? cell.movedVariant === 'A'
                                          ? 'Iyer, Roy'
                                          : 'Kaur, Patel'
                                        : cell.examiners}
                                    </span>
                                  </div>
                                </div>
                              </div>
                            ) : null}
                          </div>
                        );
                      })}
                    </div>
                  ))}
                </div>

                <div
                  className={styles.hitLayer}
                  aria-hidden="true"
                  onPointerEnter={handleLayerEnter}
                  onPointerLeave={handleLayerLeave}
                >
                  {SLOTS.map((slot, slotIdx) => (
                    <div key={slot} className={styles.boardRow}>
                      <span className={styles.hitTimeSpacer} />
                      {ROOMS.map((room, roomIdx) => {
                        const hitKey = `${slotIdx}-${roomIdx}`;
                        return (
                          <div key={hitKey} className={styles.hitCellWrap}>
                            <div
                              data-hit={hitKey}
                              className={styles.hitCell}
                              onPointerEnter={(event) => handleCellEnter(slotIdx, roomIdx, event)}
                              onPointerDown={(event) =>
                                handleCellPointerDown(slotIdx, roomIdx, event)
                              }
                            />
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
      </div>
    </section>
  );
}
