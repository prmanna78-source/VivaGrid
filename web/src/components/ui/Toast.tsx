'use client';

import { createContext, useCallback, useContext, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { X } from 'lucide-react';
import { Button } from './Button';
import styles from './ui.module.css';

export interface ToastInput {
  message: string;
  tone?: 'default' | 'correction';
  actionLabel?: string;
  onAction?: () => void;
  durationMs?: number;
}

interface ToastItem extends ToastInput {
  id: number;
}

interface ToastContextValue {
  push: (toast: ToastInput) => void;
  dismiss: (id: number) => void;
}

const ToastContext = createContext<ToastContextValue | null>(null);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<Array<ToastItem>>([]);
  const nextId = useRef(1);

  const dismiss = useCallback((id: number) => {
    setItems((current) => current.filter((item) => item.id !== id));
  }, []);

  const push = useCallback(
    (toast: ToastInput) => {
      const id = nextId.current;
      nextId.current += 1;
      setItems((current) => [...current, { ...toast, id }]);
      const duration = toast.durationMs ?? 5000;
      if (duration > 0) {
        window.setTimeout(() => {
          dismiss(id);
        }, duration);
      }
    },
    [dismiss],
  );

  const value = useMemo(() => ({ push, dismiss }), [push, dismiss]);

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div className={styles.toastRegion} aria-live="polite" aria-atomic="false">
        {items.map((item) => (
          <div
            key={item.id}
            role="status"
            className={[
              styles.toast,
              item.tone === 'correction' ? styles.toastCorrection : '',
            ]
              .filter(Boolean)
              .join(' ')}
          >
            <span className={styles.toastMessage}>{item.message}</span>
            {item.actionLabel && item.onAction ? (
              <Button
                variant="quiet"
                size="compact"
                onClick={() => {
                  item.onAction?.();
                  dismiss(item.id);
                }}
              >
                {item.actionLabel}
              </Button>
            ) : null}
            <button
              type="button"
              className={styles.toastClose}
              aria-label="Close"
              onClick={() => dismiss(item.id)}
            >
              <X size={15} strokeWidth={1.5} aria-hidden="true" />
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast(): ToastContextValue {
  const ctx = useContext(ToastContext);
  if (!ctx) {
    throw new Error('useToast must be used inside ToastProvider.');
  }
  return ctx;
}
