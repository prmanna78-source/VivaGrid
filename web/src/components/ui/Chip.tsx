import type { ReactNode } from 'react';
import styles from './ui.module.css';

export type ChipTone = 'draft' | 'published' | 'marked' | 'correction' | 'neutral';

export interface ChipProps {
  tone?: ChipTone;
  children: ReactNode;
  className?: string;
}

const toneClass: Record<ChipTone, string> = {
  draft: styles.chipDraft,
  published: styles.chipPublished,
  marked: styles.chipMarked,
  correction: styles.chipCorrection,
  neutral: styles.chipNeutral,
};

export function Chip({ tone = 'neutral', children, className }: ChipProps) {
  return (
    <span className={[styles.chip, toneClass[tone], className ?? ''].filter(Boolean).join(' ')}>
      {children}
    </span>
  );
}
