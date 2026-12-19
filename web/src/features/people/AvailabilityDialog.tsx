'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { Button, Dialog, ErrorNote, Waiting } from '@/components/ui';
import { api } from '@/lib/api/client';
import type { Availability, AvailabilityIn, Slot } from '@/lib/api/types';
import { formatIstTime } from '@/lib/time';
import { groupSlotsByDay, toErrorLike } from './helpers';
import type { RosterKind } from './helpers';
import styles from './people.module.css';

interface AvailabilityTarget {
  kind: RosterKind;
  id: number;
  code: string;
  name: string;
}

interface AvailabilityDialogProps {
  roundId: string;
  target: AvailabilityTarget;
  slots: Array<Slot>;
  onClose: () => void;
  onSaved: (message: string) => void;
}

function setsEqual(a: Set<number>, b: Set<number>): boolean {
  if (a.size !== b.size) {
    return false;
  }
  for (const item of a) {
    if (!b.has(item)) {
      return false;
    }
  }
  return true;
}

export function AvailabilityDialog({
  roundId,
  target,
  slots,
  onClose,
  onSaved,
}: AvailabilityDialogProps) {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [initialIds, setInitialIds] = useState<Set<number>>(new Set());
  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set());
  const [paintMode, setPaintMode] = useState<'open' | 'closed' | null>(null);
  const buttonRefs = useRef<Map<number, HTMLButtonElement>>(new Map());

  const dayGroups = useMemo(() => groupSlotsByDay(slots), [slots]);
  const orderedSlotIds = useMemo(
    () => dayGroups.flatMap((group) => group.slots.map((slot) => slot.id)),
    [dayGroups],
  );
  const isDirty = !setsEqual(initialIds, selectedIds);

  useEffect(() => {
    let active = true;
    api<Availability>(`/rounds/${roundId}/${target.kind}/${target.id}/availability`)
      .then((data) => {
        if (!active) {
          return;
        }
        const next = new Set(data.slot_ids);
        setInitialIds(next);
        setSelectedIds(new Set(next));
      })
      .catch((error_: unknown) => {
        if (!active) {
          return;
        }
        setError(error_);
      })
      .finally(() => {
        if (active) {
          setLoading(false);
        }
      });
    return () => {
      active = false;
    };
  }, [roundId, target.id, target.kind]);

  useEffect(() => {
    if (paintMode === null) {
      return;
    }
    function endPaint() {
      setPaintMode(null);
    }
    window.addEventListener('pointerup', endPaint);
    window.addEventListener('pointercancel', endPaint);
    return () => {
      window.removeEventListener('pointerup', endPaint);
      window.removeEventListener('pointercancel', endPaint);
    };
  }, [paintMode]);

  function applySlot(slotId: number, mode: 'open' | 'closed') {
    setSelectedIds((current) => {
      const has = current.has(slotId);
      if (mode === 'open' && has) {
        return current;
      }
      if (mode === 'closed' && !has) {
        return current;
      }
      const next = new Set(current);
      if (mode === 'open') {
        next.add(slotId);
      } else {
        next.delete(slotId);
      }
      return next;
    });
  }

  function startPaint(slotId: number) {
    const mode: 'open' | 'closed' = selectedIds.has(slotId) ? 'closed' : 'open';
    setPaintMode(mode);
    applySlot(slotId, mode);
  }

  function toggleDay(daySlotIds: Array<number>, open: boolean) {
    setSelectedIds((current) => {
      const next = new Set(current);
      for (const id of daySlotIds) {
        if (open) {
          next.add(id);
        } else {
          next.delete(id);
        }
      }
      return next;
    });
  }

  function handleSlotKeyDown(event: React.KeyboardEvent<HTMLButtonElement>, slotId: number) {
    if (event.key === ' ' || event.key === 'Enter') {
      event.preventDefault();
      applySlot(slotId, selectedIds.has(slotId) ? 'closed' : 'open');
      return;
    }
    const index = orderedSlotIds.indexOf(slotId);
    if (index === -1) {
      return;
    }
    let nextIndex = -1;
    if (event.key === 'ArrowRight' || event.key === 'ArrowDown') {
      nextIndex = Math.min(orderedSlotIds.length - 1, index + 1);
    } else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') {
      nextIndex = Math.max(0, index - 1);
    } else if (event.key === 'Home') {
      nextIndex = 0;
    } else if (event.key === 'End') {
      nextIndex = orderedSlotIds.length - 1;
    }
    if (nextIndex === -1 || nextIndex === index) {
      return;
    }
    event.preventDefault();
    const targetId = orderedSlotIds[nextIndex];
    buttonRefs.current.get(targetId)?.focus();
  }

  function handleDiscard() {
    setSelectedIds(new Set(initialIds));
    setError(null);
  }

  async function handleSave() {
    setSaving(true);
    setError(null);
    const body: AvailabilityIn = {
      slot_ids: [...selectedIds].sort((a, b) => a - b),
    };
    try {
      const saved = await api<Availability>(
        `/rounds/${roundId}/${target.kind}/${target.id}/availability`,
        { method: 'PUT', body },
      );
      const next = new Set(saved.slot_ids);
      setInitialIds(next);
      setSelectedIds(new Set(next));
      onSaved(`Saved availability for ${target.name}.`);
      onClose();
    } catch (error_) {
      setError(error_);
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog
      open
      onClose={onClose}
      title={`Availability: ${target.name} (${target.code})`}
      footer={
        <div className={`${styles.saveBar} ${isDirty ? styles.saveBarDirty : ''}`}>
          <span className={styles.saveBarText} role="status" aria-live="polite">
            {selectedIds.size} of {slots.length} slots open
            {isDirty ? ' — unsaved changes' : ''}
          </span>
          <div className={styles.dialogFooterEnd}>
            {isDirty ? (
              <Button variant="quiet" size="compact" onClick={handleDiscard} disabled={saving}>
                Discard
              </Button>
            ) : null}
            <Button variant="quiet" size="compact" onClick={onClose} disabled={saving}>
              Close
            </Button>
            <Button
              variant="primary"
              size="compact"
              busy={saving}
              disabled={loading || !isDirty}
              onClick={() => {
                void handleSave();
              }}
            >
              Save changes
            </Button>
          </div>
        </div>
      }
    >
      <p className={styles.painterHint}>
        Click and drag to paint slots open or closed, or move with arrow keys and press Space or
        Enter.
      </p>
      <ErrorNote error={toErrorLike(error)} />
      {loading ? (
        <Waiting label="Loading slots." />
      ) : dayGroups.length === 0 ? (
        <p className={styles.muted}>This round has no slots yet.</p>
      ) : (
        <>
          <div className={styles.painterLegend}>
            <div className={styles.legendItems}>
              <span className={styles.legendSwatch}>
                <span className={`${styles.swatchBox} ${styles.swatchOpen}`} aria-hidden="true" />
                <span>Open</span>
              </span>
              <span className={styles.legendSwatch}>
                <span
                  className={`${styles.swatchBox} ${styles.swatchClosed}`}
                  aria-hidden="true"
                />
                <span>Closed</span>
              </span>
            </div>
            <div className={styles.dayActions}>
              <Button
                variant="secondary"
                size="compact"
                onClick={() => toggleDay(orderedSlotIds, true)}
              >
                Open all
              </Button>
              <Button
                variant="quiet"
                size="compact"
                onClick={() => toggleDay(orderedSlotIds, false)}
              >
                Close all
              </Button>
            </div>
          </div>

          <div className={styles.painterDays}>
            {dayGroups.map((group) => {
              const ids = group.slots.map((slot) => slot.id);
              const openCount = ids.filter((id) => selectedIds.has(id)).length;
              return (
                <section key={group.dayKey} className={styles.dayBlock} aria-label={group.label}>
                  <div className={styles.dayHeader}>
                    <h3 className={styles.dayTitle}>
                      {group.label}{' '}
                      <span className={styles.muted}>
                        ({openCount}/{ids.length} open)
                      </span>
                    </h3>
                    <div className={styles.dayActions}>
                      <Button
                        variant="quiet"
                        size="compact"
                        onClick={() => toggleDay(ids, true)}
                      >
                        Open day
                      </Button>
                      <Button
                        variant="quiet"
                        size="compact"
                        onClick={() => toggleDay(ids, false)}
                      >
                        Close day
                      </Button>
                    </div>
                  </div>
                  <div className={styles.slotGrid}>
                    {group.slots.map((slot) => {
                      const isOpen = selectedIds.has(slot.id);
                      const timeLabel = formatIstTime(slot.start_at);
                      return (
                        <button
                          key={slot.id}
                          ref={(node) => {
                            if (node) {
                              buttonRefs.current.set(slot.id, node);
                            } else {
                              buttonRefs.current.delete(slot.id);
                            }
                          }}
                          type="button"
                          aria-pressed={isOpen}
                          aria-label={`${group.label} ${timeLabel}, ${isOpen ? 'open' : 'closed'}`}
                          className={`${styles.slotCell} ${isOpen ? styles.slotCellOpen : ''}`}
                          onPointerDown={(event) => {
                            if (event.button !== 0) {
                              return;
                            }
                            event.preventDefault();
                            startPaint(slot.id);
                          }}
                          onPointerEnter={() => {
                            if (paintMode !== null) {
                              applySlot(slot.id, paintMode);
                            }
                          }}
                          onKeyDown={(event) => handleSlotKeyDown(event, slot.id)}
                        >
                          <span>{timeLabel}</span>
                          <span className={styles.slotState}>{isOpen ? 'Open' : 'Off'}</span>
                        </button>
                      );
                    })}
                  </div>
                </section>
              );
            })}
          </div>
        </>
      )}
    </Dialog>
  );
}
