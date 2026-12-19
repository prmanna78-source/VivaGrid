import { useId } from 'react';
import type { ReactNode, SelectHTMLAttributes } from 'react';
import { ChevronDown } from 'lucide-react';
import { FieldShell } from './Field';
import styles from './ui.module.css';

export interface SelectProps extends SelectHTMLAttributes<HTMLSelectElement> {
  label?: string;
  hint?: string;
  error?: string | null;
  children: ReactNode;
}

export function Select({ label, hint, error, id, className, children, ...props }: SelectProps) {
  const generatedId = useId();
  const selectId = id ?? generatedId;
  const describedBy = [hint ? `${selectId}-hint` : '', error ? `${selectId}-error` : '']
    .filter(Boolean)
    .join(' ');

  const control = (
    <span className={styles.selectWrap}>
      <select
        id={selectId}
        className={[styles.select, error ? styles.controlInvalid : '', className ?? '']
          .filter(Boolean)
          .join(' ')}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy || undefined}
        {...props}
      >
        {children}
      </select>
      <ChevronDown className={styles.selectChevron} size={15} strokeWidth={1.5} aria-hidden="true" />
    </span>
  );

  if (!label) {
    return control;
  }

  return (
    <FieldShell label={label} htmlFor={selectId} hint={hint} error={error}>
      {control}
    </FieldShell>
  );
}
