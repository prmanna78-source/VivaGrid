'use client';

import { useEffect, useState } from 'react';
import styles from './ui.module.css';

export interface WaitingProps {
  label?: string;
}

export function Waiting({
  label = 'Starting the server. The first request after a quiet period can take a few seconds.',
}: WaitingProps) {
  const [slow, setSlow] = useState(false);

  useEffect(() => {
    const timer = window.setTimeout(() => setSlow(true), 2000);
    return () => window.clearTimeout(timer);
  }, []);

  return (
    <div className={styles.waiting} role="status" aria-live="polite">
      <span>{label}</span>
      {slow ? <span className={styles.waitingSecondary}>Still starting.</span> : null}
    </div>
  );
}
