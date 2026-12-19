'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { KeyboardEvent as ReactKeyboardEvent, PointerEvent as ReactPointerEvent } from 'react';

export interface BookingItem {
  id: string;
  student: string;
  examiners: string;
}

export interface BlockPhysics {
  id: string;
  x: number;
  y: number;
  z: number;
  targetX: number;
  targetY: number;
  leanX: number;
  leanY: number;
  targetLeanX: number;
  targetLeanY: number;
  swapLift: number;
  slotEl: HTMLDivElement | null;
  shadowEl: HTMLDivElement | null;
  raiseEl: HTMLDivElement | null;
}

export const ROOMS = ['Seminar', 'Lab 2', 'Lab 5'];
export const SLOTS = ['09:00', '09:30', '10:00', '10:30', '11:00', '11:30', '12:00', '14:00'];
const DESKTOP_SLOTS = [0, 1, 2, 3, 4, 5, 6, 7];
const MOBILE_SLOTS = [3, 4, 5, 6];
const DESKTOP_ROOMS = [0, 1, 2];
const MOBILE_ROOMS = [0, 1];

const INITIAL_SLOTS: Record<string, BookingItem> = {
  '0-0': { id: '23CS001', student: '23CS001 Aarav Sharma', examiners: 'Nair, Iyer' },
  '0-1': { id: '23CS002', student: '23CS002 Diya Nair', examiners: 'Kulkarni, Roy' },
  '0-2': { id: '23CS003', student: '23CS003 Rohan Kulkarni', examiners: 'Patel, Kaur' },
  '1-0': { id: '23CS004', student: '23CS004 Ishita Banerjee', examiners: 'Iyer, Roy' },
  '1-1': { id: '23CS005', student: '23CS005 Karthik Reddy', examiners: 'Chatterjee, Nair' },
  '1-2': { id: '23CS006', student: '23CS006 Simran Gill', examiners: 'Kulkarni, Patel' },
  '2-0': { id: '23CS007', student: '23CS007 Aditya Iyer', examiners: 'Roy, Kaur' },
  '2-1': { id: '23CS008', student: '23CS008 Zoya Khan', examiners: 'Nair, Patel' },
  '3-0': { id: '23CS009', student: '23CS009 Vikram Joshi', examiners: 'Iyer, Chatterjee' },
  '3-2': { id: '23CS010', student: '23CS010 Meera Menon', examiners: 'Kaur, Roy' },
  '4-0': { id: '23CS011', student: '23CS011 Pooja Mehta', examiners: 'Kulkarni, Roy' },
  '4-1': { id: '23CS012', student: '23CS012 Devika Sen', examiners: 'Patel, Nair' },
  '4-2': { id: '23CS013', student: '23CS013 Kabir Das', examiners: 'Iyer, Kaur' },
  '5-0': { id: '23CS014', student: '23CS014 Tara Bose', examiners: 'Chatterjee, Roy' },
  '5-1': { id: '23CS015', student: '23CS015 Arjun Verma', examiners: 'Nair, Kulkarni' },
  '5-2': { id: '23CS016', student: '23CS016 Sneha Pillai', examiners: 'Patel, Iyer' },
  '6-0': { id: '23CS017', student: '23CS017 Ananya Sen', examiners: 'Roy, Kaur' },
  '6-2': { id: '23CS018', student: '23CS018 Kiran Das', examiners: 'Nair, Chatterjee' },
  '7-0': { id: '23CS019', student: '23CS019 Nia Verma', examiners: 'Iyer, Patel' },
  '7-1': { id: '23CS020', student: '23CS020 Mira Patel', examiners: 'Kulkarni, Kaur' },
  '7-2': { id: '23CS021', student: '23CS021 Omkar Desai', examiners: 'Roy, Nair' },
};

const RX_DEG = 30;
const RZ_DEG = -6;
const PERSPECTIVE_PX = 3200;
const BLOCK_BASE_Z = 26;
const HOVER_LIFT_PX = 34;
const DRAG_LIFT_PX = 48;
const BLOCK_MAX_Z = BLOCK_BASE_Z + DRAG_LIFT_PX + 10;
const SAFE_MARGIN_PX = 4;
const SWITCH_DEBOUNCE_MS = 60;
const TOUCH_DRAG_HOLD_MS = 250;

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
  let high = 1.8;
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

export function useHeroBoard() {
  const [slots, setSlots] = useState<Record<string, BookingItem | null>>(() => ({
    ...INITIAL_SLOTS,
  }));
  const [isMobileBoard, setIsMobileBoard] = useState(false);
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [dropSlotKey, setDropSlotKey] = useState<string | null>(null);
  const [hoveredReducedKey, setHoveredReducedKey] = useState<string | null>(null);
  const [kbPickedKey, setKbPickedKey] = useState<string | null>(null);
  const [kbCursorKey, setKbCursorKey] = useState<string | null>(null);
  const [announcement, setAnnouncement] = useState('');

  const viewportRef = useRef<HTMLDivElement>(null);
  const boardRef = useRef<HTMLDivElement>(null);
  const gridWrapRef = useRef<HTMLDivElement>(null);

  const slotsRef = useRef<Record<string, BookingItem | null>>(slots);

  const transformMetaRef = useRef({
    scale: 0.9,
    ox: 0,
    oy: 0,
    boardW: 920,
    boardH: 960,
    gridLeft: 20,
    gridTop: 76,
    timeColW: 60,
    gap: 10,
    cellW: 262.67,
    cellH: 98,
  });

  const physicsRef = useRef<Map<string, BlockPhysics>>(new Map());
  const hoveredIdRef = useRef<string | null>(null);
  const dragRef = useRef<{
    active: boolean;
    pendingTouch: boolean;
    pointerId: number;
    captureEl: HTMLButtonElement | null;
    itemId: string;
    fromSlotKey: string;
    startClientX: number;
    startClientY: number;
    grabOffsetX: number;
    grabOffsetY: number;
    currentSlotKey: string | null;
    holdTimer: number | null;
  } | null>(null);

  const switchTimerRef = useRef<number | null>(null);
  const touchTapTimerRef = useRef<number | null>(null);
  const rafIdRef = useRef(0);
  const lastTimeRef = useRef(0);
  const reducedMotionRef = useRef(false);

  const visibleSlotIndices = isMobileBoard ? MOBILE_SLOTS : DESKTOP_SLOTS;
  const visibleRoomIndices = isMobileBoard ? MOBILE_ROOMS : DESKTOP_ROOMS;

  const slotToBoardXY = useCallback((slotIdx: number, roomIdx: number) => {
    const m = transformMetaRef.current;
    const isMob = window.innerWidth <= 640;
    const visibleSlots = isMob ? [3, 4, 5, 6] : [0, 1, 2, 3, 4, 5, 6, 7];
    const rowPos = Math.max(0, visibleSlots.indexOf(slotIdx));
    const x = m.timeColW + m.gap + roomIdx * (m.cellW + m.gap);
    const y = rowPos * (m.cellH + m.gap);
    return { x, y };
  }, []);

  const syncTargetPositions = useCallback(
    (snapImmediately = false) => {
      const currentSlots = slotsRef.current;
      for (const [slotKey, item] of Object.entries(currentSlots)) {
        if (!item) {
          continue;
        }
        const [sStr, rStr] = slotKey.split('-');
        const pos = slotToBoardXY(Number(sStr), Number(rStr));
        const phys = physicsRef.current.get(item.id);
        if (phys) {
          phys.targetX = pos.x;
          phys.targetY = pos.y;
          if (snapImmediately || (phys.x === 0 && phys.y === 0 && pos.x !== 0)) {
            phys.x = pos.x;
            phys.y = pos.y;
          }
        }
      }
    },
    [slotToBoardXY],
  );

  const screenToGridXY = useCallback((clientX: number, clientY: number, zPlane: number) => {
    const vp = viewportRef.current;
    if (!vp) {
      return null;
    }
    const rect = vp.getBoundingClientRect();
    const m = transformMetaRef.current;
    const px = clientX - (rect.left + rect.width / 2);
    const py = clientY - (rect.top + rect.height / 2);

    const rx = (RX_DEG * Math.PI) / 180;
    const rz = (RZ_DEG * Math.PI) / 180;
    const cosX = Math.cos(rx);
    const sinX = Math.sin(rx);
    const cosZ = Math.cos(rz);
    const sinZ = Math.sin(rz);

    const denom = PERSPECTIVE_PX * cosX + py * sinX;
    const numer = PERSPECTIVE_PX * cosX + m.oy * sinX - m.scale * zPlane;
    const t = Math.abs(denom) > 1 ? numer / denom : 1;

    const xRel = t * px - m.ox;
    const yRel = t * py - m.oy;
    const zRel = PERSPECTIVE_PX * (1 - t);

    const x1 = xRel / m.scale;
    const y1 = (yRel * cosX + zRel * sinX) / m.scale;
    const bx = x1 * cosZ + y1 * sinZ;
    const by = -x1 * sinZ + y1 * cosZ;

    const gx = bx + m.boardW / 2 - m.gridLeft;
    const gy = by + m.boardH / 2 - m.gridTop;
    return { gx, gy };
  }, []);

  const gridXYToSlot = useCallback((centerX: number, centerY: number): string | null => {
    const m = transformMetaRef.current;
    const isMob = window.innerWidth <= 640;
    const visSlots = isMob ? [3, 4, 5, 6] : [0, 1, 2, 3, 4, 5, 6, 7];
    const visRooms = isMob ? [0, 1] : [0, 1, 2];

    const colStep = m.cellW + m.gap;
    const rowStep = m.cellH + m.gap;
    const colFloat = (centerX - (m.timeColW + m.gap)) / colStep;
    const rowFloat = centerY / rowStep;

    const colIdx = Math.floor(colFloat);
    const rowIdx = Math.floor(rowFloat);

    if (colIdx < 0 || colIdx >= visRooms.length || rowIdx < 0 || rowIdx >= visSlots.length) {
      return null;
    }
    return `${visSlots[rowIdx]}-${visRooms[colIdx]}`;
  }, []);

  const tick = useCallback(function tick(now: number) {
    rafIdRef.current = 0;
    const dt = lastTimeRef.current
      ? Math.min(0.05, (now - lastTimeRef.current) / 1000)
      : 1 / 60;
    lastTimeRef.current = now;

    const drag = dragRef.current;
    const activeDragId = drag?.active ? drag.itemId : null;
    const hoveredId = hoveredIdRef.current;

    // Smooth ease-out constants: ~500ms rise (tau=0.14s), ~900ms settle (tau=0.25s), ~480ms glide (tau=0.13s)
    const riseFactor = 1 - Math.exp(-dt / 0.14);
    const sinkFactor = 1 - Math.exp(-dt / 0.25);
    const glideFactor = 1 - Math.exp(-dt / 0.13);
    const leanFactor = 1 - Math.exp(-dt / 0.12);

    let keepRunning = activeDragId !== null || hoveredId !== null;

    for (const phys of physicsRef.current.values()) {
      const isDragged = phys.id === activeDragId;
      const isHovered = phys.id === hoveredId && !activeDragId;

      if (!isDragged) {
        const dx = phys.targetX - phys.x;
        const dy = phys.targetY - phys.y;
        if (Math.abs(dx) < 0.1 && Math.abs(dy) < 0.1) {
          phys.x = phys.targetX;
          phys.y = phys.targetY;
          phys.swapLift = 0;
        } else {
          phys.x += dx * glideFactor;
          phys.y += dy * glideFactor;
          keepRunning = true;
        }
      }

      const targetZ = isDragged
        ? DRAG_LIFT_PX
        : isHovered
          ? HOVER_LIFT_PX
          : phys.swapLift > 0.5
            ? phys.swapLift
            : 0;
      if (phys.swapLift > 0 && Math.hypot(phys.targetX - phys.x, phys.targetY - phys.y) < 28) {
        phys.swapLift = 0;
      }

      const zFactor = targetZ > phys.z ? riseFactor : sinkFactor;
      const dz = targetZ - phys.z;
      if (Math.abs(dz) < 0.06 && targetZ === 0) {
        phys.z = 0;
      } else {
        phys.z += dz * zFactor;
        if (phys.z > 0.06 || targetZ > 0) {
          keepRunning = true;
        }
      }

      const tLeanX = isHovered ? phys.targetLeanX : 0;
      const tLeanY = isHovered ? phys.targetLeanY : 0;
      const dlx = tLeanX - phys.leanX;
      const dly = tLeanY - phys.leanY;
      if (Math.abs(dlx) < 0.02 && Math.abs(dly) < 0.02 && tLeanX === 0 && tLeanY === 0) {
        phys.leanX = 0;
        phys.leanY = 0;
      } else {
        phys.leanX += dlx * leanFactor;
        phys.leanY += dly * leanFactor;
        keepRunning = true;
      }

      const liftGap = phys.z * 0.72;
      const wallExtra = phys.z * 0.28;
      const wallScale = (BLOCK_BASE_Z + wallExtra) / BLOCK_BASE_Z;
      const shadowAlpha = Math.min(1, phys.z / HOVER_LIFT_PX) * 0.92;

      if (phys.slotEl) {
        phys.slotEl.style.setProperty('--bx', `${phys.x.toFixed(2)}px`);
        phys.slotEl.style.setProperty('--by', `${phys.y.toFixed(2)}px`);
      }
      if (phys.raiseEl) {
        phys.raiseEl.style.setProperty('--lift-gap', `${liftGap.toFixed(2)}px`);
        phys.raiseEl.style.setProperty('--wall-extra', `${wallExtra.toFixed(2)}px`);
        phys.raiseEl.style.setProperty('--wall-scale', wallScale.toFixed(4));
        phys.raiseEl.style.setProperty('--lean-x', `${phys.leanX.toFixed(2)}deg`);
        phys.raiseEl.style.setProperty('--lean-y', `${phys.leanY.toFixed(2)}deg`);
      }
      if (phys.shadowEl) {
        phys.shadowEl.style.setProperty('--lift-gap', `${liftGap.toFixed(2)}px`);
        phys.shadowEl.style.setProperty('--shadow-alpha', shadowAlpha.toFixed(3));
      }
    }

    if (keepRunning) {
      rafIdRef.current = window.requestAnimationFrame(tick);
    } else {
      lastTimeRef.current = 0;
    }
  }, []);

  const ensureLoop = useCallback(() => {
    if (reducedMotionRef.current || rafIdRef.current) {
      return;
    }
    lastTimeRef.current = performance.now();
    rafIdRef.current = window.requestAnimationFrame(tick);
  }, [tick]);

  useEffect(() => {
    reducedMotionRef.current = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const vp = viewportRef.current;
    const board = boardRef.current;
    const gridWrap = gridWrapRef.current;
    if (!vp || !board || !gridWrap) {
      return;
    }

    function updateScale() {
      if (!vp || !board || !gridWrap) {
        return;
      }
      const isNarrow = window.innerWidth <= 640;
      setIsMobileBoard(isNarrow);
      const vw = vp.clientWidth;
      const vh = vp.clientHeight;
      const bw = board.offsetWidth || (isNarrow ? 470 : 920);
      const bh = board.offsetHeight || (isNarrow ? 410 : 960);
      const { scale, ox, oy, projectedH } = fitBoardScale(vw, vh, bw, bh);

      const m = transformMetaRef.current;
      m.scale = scale;
      m.ox = ox;
      m.oy = oy;
      m.boardW = bw;
      m.boardH = bh;
      m.gridLeft = gridWrap.offsetLeft;
      m.gridTop = gridWrap.offsetTop;
      m.timeColW = isNarrow ? 44 : 60;
      m.gap = isNarrow ? 8 : 10;
      m.cellH = isNarrow ? 76 : 98;
      const innerGridW = gridWrap.offsetWidth || bw - 42;
      const roomCount = isNarrow ? 2 : 3;
      m.cellW = (innerGridW - m.timeColW - m.gap * roomCount) / roomCount;

      vp.style.setProperty('--board-scale', scale.toFixed(4));
      vp.style.setProperty('--board-ox', `${ox.toFixed(1)}px`);
      vp.style.setProperty('--board-oy', `${oy.toFixed(1)}px`);
      vp.style.setProperty('--cell-w', `${m.cellW.toFixed(2)}px`);
      vp.style.setProperty('--cell-h', `${m.cellH}px`);
      if (window.innerWidth <= 1080) {
        vp.style.setProperty('--mobile-stage-h', `${Math.ceil(projectedH)}px`);
      }

      syncTargetPositions(true);
      for (const phys of physicsRef.current.values()) {
        if (phys.slotEl) {
          phys.slotEl.style.setProperty('--bx', `${phys.x.toFixed(2)}px`);
          phys.slotEl.style.setProperty('--by', `${phys.y.toFixed(2)}px`);
        }
      }
    }

    updateScale();
    const observer = new ResizeObserver(updateScale);
    observer.observe(vp);
    observer.observe(board);
    return () => observer.disconnect();
  }, [syncTargetPositions]);

  useEffect(() => {
    slotsRef.current = slots;
    syncTargetPositions(reducedMotionRef.current);
    if (reducedMotionRef.current) {
      for (const phys of physicsRef.current.values()) {
        if (phys.slotEl) {
          phys.slotEl.style.setProperty('--bx', `${phys.targetX.toFixed(2)}px`);
          phys.slotEl.style.setProperty('--by', `${phys.targetY.toFixed(2)}px`);
        }
      }
      return;
    }
    ensureLoop();
  }, [slots, syncTargetPositions, ensureLoop]);

  useEffect(() => {
    return () => {
      if (rafIdRef.current) {
        window.cancelAnimationFrame(rafIdRef.current);
        rafIdRef.current = 0;
        lastTimeRef.current = 0;
      }
      if (switchTimerRef.current !== null) {
        window.clearTimeout(switchTimerRef.current);
        switchTimerRef.current = null;
      }
      if (touchTapTimerRef.current !== null) {
        window.clearTimeout(touchTapTimerRef.current);
        touchTapTimerRef.current = null;
      }
    };
  }, []);

  const scheduleHover = useCallback(
    (nextId: string | null) => {
      if (switchTimerRef.current !== null) {
        window.clearTimeout(switchTimerRef.current);
        switchTimerRef.current = null;
      }
      if (nextId === hoveredIdRef.current) {
        return;
      }
      switchTimerRef.current = window.setTimeout(() => {
        switchTimerRef.current = null;
        if (hoveredIdRef.current !== nextId) {
          hoveredIdRef.current = nextId;
          ensureLoop();
        }
      }, SWITCH_DEBOUNCE_MS);
    },
    [ensureLoop],
  );

  const commitDrop = useCallback(
    (fromSlotKey: string, toSlotKey: string | null) => {
      if (!toSlotKey || toSlotKey === fromSlotKey) {
        return;
      }
      const current = slotsRef.current;
      const movedItem = current[fromSlotKey];
      if (!movedItem) {
        return;
      }
      const displacedItem = current[toSlotKey];
      if (displacedItem) {
        const dispPhys = physicsRef.current.get(displacedItem.id);
        if (dispPhys) {
          dispPhys.swapLift = 20;
        }
      }
      const next = {
        ...current,
        [fromSlotKey]: displacedItem ?? null,
        [toSlotKey]: movedItem,
      };
      slotsRef.current = next;
      setSlots(next);
    },
    [],
  );

  const cancelDrag = useCallback(() => {
    const drag = dragRef.current;
    if (!drag) {
      return;
    }
    if (drag.holdTimer !== null) {
      window.clearTimeout(drag.holdTimer);
    }
    if (drag.captureEl) {
      try {
        drag.captureEl.releasePointerCapture(drag.pointerId);
      } catch {
        // Ignore if capture was already released
      }
    }
    dragRef.current = null;
    setDraggingId(null);
    setDropSlotKey(null);
    ensureLoop();
  }, [ensureLoop]);

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape' && dragRef.current) {
        event.preventDefault();
        cancelDrag();
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [cancelDrag]);

  const handleCellPointerEnter = useCallback(
    (slotKey: string, event: ReactPointerEvent<HTMLButtonElement>) => {
      if (event.pointerType === 'touch' || dragRef.current?.active) {
        return;
      }
      const item = slotsRef.current[slotKey];
      if (reducedMotionRef.current) {
        setHoveredReducedKey(item ? slotKey : null);
        return;
      }
      scheduleHover(item ? item.id : null);
    },
    [scheduleHover],
  );

  const handleLayerPointerLeave = useCallback(
    (event: ReactPointerEvent<HTMLDivElement>) => {
      if (event.pointerType === 'touch' || dragRef.current?.active) {
        return;
      }
      if (reducedMotionRef.current) {
        setHoveredReducedKey(null);
        return;
      }
      scheduleHover(null);
    },
    [scheduleHover],
  );

  const handleCellPointerDown = useCallback(
    (slotKey: string, event: ReactPointerEvent<HTMLButtonElement>) => {
      if (event.button !== 0 && event.pointerType !== 'touch') {
        return;
      }
      const item = slotsRef.current[slotKey];
      if (!item) {
        return;
      }

      if (event.pointerType === 'touch') {
        const holdTimer = window.setTimeout(() => {
          const d = dragRef.current;
          if (!d || !d.pendingTouch) {
            return;
          }
          d.pendingTouch = false;
          d.active = true;
          d.holdTimer = null;
          if (d.captureEl) {
            try {
              d.captureEl.setPointerCapture(d.pointerId);
            } catch {
              // Ignore if capture is unsupported
            }
          }
          const pt = screenToGridXY(d.startClientX, d.startClientY, BLOCK_BASE_Z + DRAG_LIFT_PX);
          const phys = physicsRef.current.get(d.itemId);
          if (pt && phys) {
            d.grabOffsetX = pt.gx - phys.x;
            d.grabOffsetY = pt.gy - phys.y;
          }
          setDraggingId(d.itemId);
          setDropSlotKey(d.fromSlotKey);
          ensureLoop();
        }, TOUCH_DRAG_HOLD_MS);

        dragRef.current = {
          active: false,
          pendingTouch: true,
          pointerId: event.pointerId,
          captureEl: event.currentTarget,
          itemId: item.id,
          fromSlotKey: slotKey,
          startClientX: event.clientX,
          startClientY: event.clientY,
          grabOffsetX: transformMetaRef.current.cellW / 2,
          grabOffsetY: transformMetaRef.current.cellH / 2,
          currentSlotKey: slotKey,
          holdTimer,
        };
        return;
      }

      event.currentTarget.setPointerCapture(event.pointerId);
      const pt = screenToGridXY(event.clientX, event.clientY, BLOCK_BASE_Z + HOVER_LIFT_PX);
      const phys = physicsRef.current.get(item.id);
      dragRef.current = {
        active: false,
        pendingTouch: false,
        pointerId: event.pointerId,
        captureEl: event.currentTarget,
        itemId: item.id,
        fromSlotKey: slotKey,
        startClientX: event.clientX,
        startClientY: event.clientY,
        grabOffsetX: pt && phys ? pt.gx - phys.x : transformMetaRef.current.cellW / 2,
        grabOffsetY: pt && phys ? pt.gy - phys.y : transformMetaRef.current.cellH / 2,
        currentSlotKey: slotKey,
        holdTimer: null,
      };
    },
    [ensureLoop, screenToGridXY],
  );

  const handleCellPointerMove = useCallback(
    (slotKey: string, event: ReactPointerEvent<HTMLButtonElement>) => {
      const drag = dragRef.current;
      if (drag && drag.pointerId === event.pointerId) {
        if (drag.pendingTouch) {
          const dist = Math.hypot(
            event.clientX - drag.startClientX,
            event.clientY - drag.startClientY,
          );
          if (dist > 8) {
            if (drag.holdTimer !== null) {
              window.clearTimeout(drag.holdTimer);
            }
            dragRef.current = null;
          }
          return;
        }

        if (!drag.active) {
          const dist = Math.hypot(
            event.clientX - drag.startClientX,
            event.clientY - drag.startClientY,
          );
          if (dist < 4) {
            return;
          }
          drag.active = true;
          setDraggingId(drag.itemId);
          setDropSlotKey(drag.fromSlotKey);
          ensureLoop();
        }

        const pt = screenToGridXY(event.clientX, event.clientY, BLOCK_BASE_Z + DRAG_LIFT_PX);
        const phys = physicsRef.current.get(drag.itemId);
        if (pt && phys) {
          phys.x = pt.gx - drag.grabOffsetX;
          phys.y = pt.gy - drag.grabOffsetY;
          const m = transformMetaRef.current;
          const target = gridXYToSlot(phys.x + m.cellW / 2, phys.y + m.cellH / 2);
          if (drag.currentSlotKey !== target) {
            drag.currentSlotKey = target;
            setDropSlotKey(target);
          }
        }
        return;
      }

      if (event.pointerType === 'touch' || reducedMotionRef.current) {
        return;
      }
      const item = slotsRef.current[slotKey];
      if (!item || hoveredIdRef.current !== item.id) {
        return;
      }
      const pt = screenToGridXY(event.clientX, event.clientY, BLOCK_BASE_Z);
      const phys = physicsRef.current.get(item.id);
      if (!pt || !phys) {
        return;
      }
      const m = transformMetaRef.current;
      const nx = Math.min(1, Math.max(-1, ((pt.gx - phys.x) / m.cellW) * 2 - 1));
      const ny = Math.min(1, Math.max(-1, ((pt.gy - phys.y) / m.cellH) * 2 - 1));
      phys.targetLeanY = nx * 4.5;
      phys.targetLeanX = -ny * 4.5;
      ensureLoop();
    },
    [ensureLoop, gridXYToSlot, screenToGridXY],
  );

  const handleCellPointerUp = useCallback(
    (slotKey: string, event: ReactPointerEvent<HTMLButtonElement>) => {
      const drag = dragRef.current;
      if (!drag || drag.pointerId !== event.pointerId) {
        return;
      }
      if (drag.holdTimer !== null) {
        window.clearTimeout(drag.holdTimer);
      }
      if (drag.captureEl) {
        try {
          drag.captureEl.releasePointerCapture(drag.pointerId);
        } catch {
          // Ignore if already released
        }
      }

      if (drag.active) {
        const target = drag.currentSlotKey;
        const from = drag.fromSlotKey;
        dragRef.current = null;
        setDraggingId(null);
        setDropSlotKey(null);
        commitDrop(from, target);
        ensureLoop();
        return;
      }

      dragRef.current = null;
      if (event.pointerType === 'touch' && !reducedMotionRef.current) {
        const item = slotsRef.current[slotKey];
        if (!item) {
          return;
        }
        if (touchTapTimerRef.current !== null) {
          window.clearTimeout(touchTapTimerRef.current);
        }
        hoveredIdRef.current = item.id;
        ensureLoop();
        touchTapTimerRef.current = window.setTimeout(() => {
          hoveredIdRef.current = null;
          touchTapTimerRef.current = null;
          ensureLoop();
        }, 720);
      }
    },
    [commitDrop, ensureLoop],
  );

  const handleCellPointerCancel = useCallback(
    (event: ReactPointerEvent<HTMLButtonElement>) => {
      if (dragRef.current?.pointerId === event.pointerId) {
        cancelDrag();
      }
    },
    [cancelDrag],
  );

  const describeSlot = useCallback((key: string): string => {
    const [sStr, rStr] = key.split('-');
    const slotLabel = SLOTS[Number(sStr)];
    const roomLabel = ROOMS[Number(rStr)];
    const occ = slotsRef.current[key];
    return occ ? `${roomLabel}, ${slotLabel}, ${occ.student}` : `${roomLabel}, ${slotLabel}, empty`;
  }, []);

  const handleCellKeyDown = useCallback(
    (slotKey: string, event: ReactKeyboardEvent<HTMLButtonElement>) => {
      if (kbPickedKey === null) {
        if (event.key === 'Enter' || event.key === ' ') {
          const item = slotsRef.current[slotKey];
          if (!item) {
            return;
          }
          event.preventDefault();
          setKbPickedKey(slotKey);
          setKbCursorKey(slotKey);
          hoveredIdRef.current = item.id;
          ensureLoop();
          setAnnouncement(`Picked up ${item.student}. Use arrow keys to choose a slot, Enter to drop.`);
        }
        return;
      }

      if (event.key === 'Escape') {
        event.preventDefault();
        setKbPickedKey(null);
        setKbCursorKey(null);
        hoveredIdRef.current = null;
        ensureLoop();
        setAnnouncement('Move cancelled.');
        return;
      }

      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        const from = kbPickedKey;
        const to = kbCursorKey ?? from;
        const moved = slotsRef.current[from];
        const targetOcc = slotsRef.current[to];
        setKbPickedKey(null);
        setKbCursorKey(null);
        hoveredIdRef.current = null;
        commitDrop(from, to);
        ensureLoop();
        if (moved && to !== from) {
          setAnnouncement(
            targetOcc
              ? `Swapped ${moved.student} with ${targetOcc.student}.`
              : `Moved ${moved.student} to ${describeSlot(to)}.`,
          );
        } else {
          setAnnouncement('Returned to original slot.');
        }
        return;
      }

      const [sStr, rStr] = (kbCursorKey ?? kbPickedKey).split('-');
      const curRowIdx = visibleSlotIndices.indexOf(Number(sStr));
      const curColIdx = visibleRoomIndices.indexOf(Number(rStr));
      if (curRowIdx === -1 || curColIdx === -1) {
        return;
      }

      let nextRow = curRowIdx;
      let nextCol = curColIdx;
      if (event.key === 'ArrowUp') {
        nextRow = Math.max(0, curRowIdx - 1);
      } else if (event.key === 'ArrowDown') {
        nextRow = Math.min(visibleSlotIndices.length - 1, curRowIdx + 1);
      } else if (event.key === 'ArrowLeft') {
        nextCol = Math.max(0, curColIdx - 1);
      } else if (event.key === 'ArrowRight') {
        nextCol = Math.min(visibleRoomIndices.length - 1, curColIdx + 1);
      } else {
        return;
      }

      event.preventDefault();
      const nextKey = `${visibleSlotIndices[nextRow]}-${visibleRoomIndices[nextCol]}`;
      setKbCursorKey(nextKey);
      setAnnouncement(describeSlot(nextKey));
    },
    [commitDrop, describeSlot, ensureLoop, kbCursorKey, kbPickedKey, visibleRoomIndices, visibleSlotIndices],
  );

  const registerBlockRef = useCallback(
    (id: string, field: 'slotEl' | 'shadowEl' | 'raiseEl') => (el: HTMLDivElement | null) => {
      let phys = physicsRef.current.get(id);
      if (!phys && el) {
        phys = {
          id,
          x: 0,
          y: 0,
          z: 0,
          targetX: 0,
          targetY: 0,
          leanX: 0,
          leanY: 0,
          targetLeanX: 0,
          targetLeanY: 0,
          swapLift: 0,
          slotEl: null,
          shadowEl: null,
          raiseEl: null,
        };
        physicsRef.current.set(id, phys);
      }
      if (phys) {
        phys[field] = el;
      }
    },
    [],
  );

  return {
    slots,
    visibleSlotIndices,
    visibleRoomIndices,
    draggingId,
    activeDropKey: dropSlotKey ?? kbCursorKey,
    hoveredReducedKey,
    kbPickedKey,
    announcement,
    viewportRef,
    boardRef,
    gridWrapRef,
    registerBlockRef,
    handleLayerPointerLeave,
    handleCellPointerEnter,
    handleCellPointerDown,
    handleCellPointerMove,
    handleCellPointerUp,
    handleCellPointerCancel,
    handleCellKeyDown,
  };
}
