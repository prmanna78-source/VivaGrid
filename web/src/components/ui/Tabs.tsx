'use client';

import type { KeyboardEvent } from 'react';
import styles from './ui.module.css';

export interface TabItem {
  id: string;
  label: string;
  count?: number;
}

export interface TabsProps {
  items: Array<TabItem>;
  value: string;
  onChange: (id: string) => void;
  ariaLabel: string;
}

export function Tabs({ items, value, onChange, ariaLabel }: TabsProps) {
  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const index = items.findIndex((item) => item.id === value);
    if (index === -1) {
      return;
    }

    let nextIndex = -1;
    if (event.key === 'ArrowRight') {
      nextIndex = (index + 1) % items.length;
    }
    if (event.key === 'ArrowLeft') {
      nextIndex = (index - 1 + items.length) % items.length;
    }
    if (event.key === 'Home') {
      nextIndex = 0;
    }
    if (event.key === 'End') {
      nextIndex = items.length - 1;
    }
    if (nextIndex === -1) {
      return;
    }

    event.preventDefault();
    onChange(items[nextIndex].id);
  }

  return (
    <div className={styles.tabs} role="tablist" aria-label={ariaLabel} onKeyDown={onKeyDown}>
      {items.map((item) => {
        const active = item.id === value;
        return (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={active}
            aria-label={item.count === undefined ? item.label : `${item.label} (${item.count} bookings)`}
            tabIndex={active ? 0 : -1}
            className={[styles.tab, active ? styles.tabActive : ''].filter(Boolean).join(' ')}
            onClick={() => onChange(item.id)}
          >
            <span>{item.label}</span>
            {item.count !== undefined ? (
              <span className={styles.tabCount}>({item.count})</span>
            ) : null}
          </button>
        );
      })}
    </div>
  );
}
