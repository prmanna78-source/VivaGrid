'use client';

import { useState } from 'react';
import { OctagonAlert } from 'lucide-react';
import styles from './ui.module.css';

export interface ErrorLike {
  message: string;
  fields?: Record<string, string> | null;
  requestId?: string | null;
}

export interface ErrorNoteProps {
  error: ErrorLike | null | undefined;
}

export function ErrorNote({ error }: ErrorNoteProps) {
  const [copied, setCopied] = useState(false);

  if (!error) {
    return null;
  }

  const fieldEntries = error.fields ? Object.entries(error.fields) : [];

  async function copyRequestId() {
    if (!error?.requestId) {
      return;
    }
    try {
      await navigator.clipboard.writeText(error.requestId);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  }

  return (
    <div className={styles.errorNote} role="alert">
      <div className={styles.errorHead}>
        <OctagonAlert size={16} strokeWidth={1.5} className={styles.errorIcon} aria-hidden="true" />
        <span>{error.message}</span>
      </div>
      {fieldEntries.length > 0 ? (
        <ul className={styles.errorFields}>
          {fieldEntries.map(([field, message]) => (
            <li key={field}>
              <strong>{field}:</strong> {message}
            </li>
          ))}
        </ul>
      ) : null}
      {error.requestId ? (
        <div className={styles.errorMeta}>
          <span>Request {error.requestId}</span>
          <button
            type="button"
            className={styles.copyButton}
            onClick={() => {
              void copyRequestId();
            }}
          >
            {copied ? 'Copied' : 'Copy'}
          </button>
        </div>
      ) : null}
    </div>
  );
}
