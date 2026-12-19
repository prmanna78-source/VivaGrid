'use client';

import { DemoButton } from '@/components/site/DemoButton';
import styles from './hero.module.css';
import { ROOMS, SLOTS, useHeroBoard } from './useHeroBoard';

export function HeroSection() {
  const {
    slots,
    visibleSlotIndices,
    visibleRoomIndices,
    draggingId,
    activeDropKey,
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
  } = useHeroBoard();

  const visibleSlotSet = new Set(visibleSlotIndices);
  const visibleRoomSet = new Set(visibleRoomIndices);

  const visibleBookings = Object.entries(slots).filter(([key, item]) => {
    if (!item) {
      return false;
    }
    const [sStr, rStr] = key.split('-');
    return visibleSlotSet.has(Number(sStr)) && visibleRoomSet.has(Number(rStr));
  });

  return (
    <section className={styles.heroSection}>
      <div className={styles.heroInner}>
        <div className={styles.heroCopy}>
          <h1 className={styles.headline}>
            <span className={styles.headlineLineOne}>Viva timetables</span>
            <span className={styles.headlineLineTwo}>that hold up.</span>
          </h1>
          <p className={styles.lead}>
            VivaGrid gives every student a slot, two examiners and a room. If someone can&apos;t be
            placed, it tells you why. If someone drops out, it moves as few bookings as it can.
          </p>
          <div className={styles.heroActions}>
            <DemoButton size="large" inlineStatus />
          </div>
        </div>

        <div className={styles.stageColumn}>
          <div className="sr-only" aria-live="polite">
            {announcement}
          </div>

          <div ref={viewportRef} className={styles.stageViewport}>
            <div
              ref={boardRef}
              className={styles.boardPlane}
              aria-label="Timetable grid showing bookings that can be lifted and rearranged"
            >
              <div className={styles.boardHeader}>
                <span>IST</span>
                {visibleRoomIndices.map((roomIdx) => (
                  <span key={ROOMS[roomIdx]}>{ROOMS[roomIdx]}</span>
                ))}
              </div>

              <div ref={gridWrapRef} className={styles.boardGridWrap}>
                <div className={styles.boardRooms}>
                  {visibleSlotIndices.map((slotIdx) => {
                    const slot = SLOTS[slotIdx];
                    return (
                      <div key={slot} className={styles.boardRow}>
                        <span className={styles.slotLabel}>{slot}</span>
                        {visibleRoomIndices.map((roomIdx) => {
                          const key = `${slotIdx}-${roomIdx}`;
                          const isDrop = activeDropKey === key && (draggingId || kbPickedKey);
                          return (
                            <div
                              key={key}
                              data-socket={key}
                              className={[styles.slotSocket, isDrop ? styles.slotSocketDrop : '']
                                .filter(Boolean)
                                .join(' ')}
                            />
                          );
                        })}
                      </div>
                    );
                  })}
                </div>

                <div className={styles.blocksLayer}>
                  {visibleBookings.map(([slotKey, item]) => {
                    if (!item) {
                      return null;
                    }
                    const isReducedHover = hoveredReducedKey === slotKey;
                    return (
                      <div
                        key={item.id}
                        ref={registerBlockRef(item.id, 'slotEl')}
                        data-block={slotKey}
                        data-booking-id={item.id}
                        className={[
                          styles.blockSlotTransform,
                          isReducedHover ? styles.blockReducedHover : '',
                        ]
                          .filter(Boolean)
                          .join(' ')}
                      >
                        <div
                          ref={registerBlockRef(item.id, 'shadowEl')}
                          className={styles.blockShadow}
                          aria-hidden="true"
                        />
                        <div ref={registerBlockRef(item.id, 'raiseEl')} className={styles.blockRaiseWrap}>
                          <div className={styles.blockFaceFront} aria-hidden="true" />
                          <div className={styles.blockFaceLeft} aria-hidden="true" />
                          <div className={styles.blockFaceRight} aria-hidden="true" />
                          <div className={styles.blockFaceBack} aria-hidden="true" />
                          <div className={styles.blockFaceTop}>
                            <span className={styles.blockStudent}>{item.student}</span>
                            <span className={styles.blockExaminers}>{item.examiners}</span>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>

                <div
                  className={[styles.hitLayer, draggingId ? styles.hitLayerDragging : '']
                    .filter(Boolean)
                    .join(' ')}
                  onPointerLeave={handleLayerPointerLeave}
                >
                  {visibleSlotIndices.map((slotIdx) => {
                    const slot = SLOTS[slotIdx];
                    return (
                      <div key={slot} className={styles.boardRow}>
                        <span className={styles.hitTimeSpacer} />
                        {visibleRoomIndices.map((roomIdx) => {
                          const hitKey = `${slotIdx}-${roomIdx}`;
                          const occ = slots[hitKey];
                          const label = occ
                            ? `${occ.student}, ${occ.examiners}, ${ROOMS[roomIdx]} at ${slot}. Press Enter to move.`
                            : `${ROOMS[roomIdx]} at ${slot}, empty`;

                          return (
                            <div key={hitKey} className={styles.hitCellWrap}>
                              <button
                                type="button"
                                data-hit={hitKey}
                                aria-label={label}
                                tabIndex={occ || kbPickedKey ? 0 : -1}
                                className={[
                                  styles.hitCell,
                                  occ ? styles.hitCellOccupied : '',
                                ]
                                  .filter(Boolean)
                                  .join(' ')}
                                onPointerEnter={(event) => handleCellPointerEnter(hitKey, event)}
                                onPointerDown={(event) => handleCellPointerDown(hitKey, event)}
                                onPointerMove={(event) => handleCellPointerMove(hitKey, event)}
                                onPointerUp={(event) => handleCellPointerUp(hitKey, event)}
                                onPointerCancel={handleCellPointerCancel}
                                onKeyDown={(event) => handleCellKeyDown(hitKey, event)}
                              />
                            </div>
                          );
                        })}
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
