'use client';

import { useState } from 'react';
import { Download } from 'lucide-react';
import { Button, Dialog, ErrorNote, Select } from '@/components/ui';
import { api } from '@/lib/api/client';
import type { ImportResult } from '@/lib/api/types';
import { toErrorLike } from './helpers';
import type { ImportKind } from './helpers';
import styles from './people.module.css';

interface ImportDialogProps {
  roundId: string;
  open: boolean;
  defaultKind: ImportKind;
  onClose: () => void;
  onImported: (kind: ImportKind, result: ImportResult) => void;
}

const IMPORT_OPTIONS: Array<{ value: ImportKind; label: string }> = [
  { value: 'examiners', label: 'Examiners' },
  { value: 'students', label: 'Students' },
  { value: 'rooms', label: 'Rooms' },
  { value: 'availability', label: 'Availability' },
];

export function ImportDialog({
  roundId,
  open,
  defaultKind,
  onClose,
  onImported,
}: ImportDialogProps) {
  const [kind, setKind] = useState<ImportKind>(defaultKind);
  const [file, setFile] = useState<File | null>(null);
  const [busyMode, setBusyMode] = useState<'check' | 'import' | null>(null);
  const [result, setResult] = useState<ImportResult | null>(null);
  const [error, setError] = useState<unknown>(null);

  function handleKindChange(next: ImportKind) {
    setKind(next);
    setResult(null);
    setError(null);
  }

  async function runUpload(dryRun: boolean) {
    if (!file) {
      return;
    }
    setBusyMode(dryRun ? 'check' : 'import');
    setError(null);
    const formData = new FormData();
    formData.append('file', file);
    try {
      const response = await api<ImportResult>(
        `/rounds/${roundId}/imports/${kind}?dry_run=${dryRun ? 'true' : 'false'}`,
        { method: 'POST', body: formData },
      );
      setResult(response);
      if (response.saved) {
        onImported(kind, response);
      }
    } catch (error_) {
      setError(error_);
    } finally {
      setBusyMode(null);
    }
  }

  const hasErrors = Boolean(result && result.errors.length > 0);
  const hasWarnings = Boolean(result && result.warnings.length > 0);

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Import CSV"
      footer={
        <div className={styles.dialogFooterRow}>
          <a
            href={`/api/imports/${kind}/template`}
            download={`${kind}.csv`}
            className={styles.toggleLabel}
          >
            <Download size={15} strokeWidth={1.5} aria-hidden="true" />
            <span>Download template ({kind}.csv)</span>
          </a>
          <div className={styles.dialogFooterEnd}>
            <Button variant="quiet" onClick={onClose} disabled={busyMode !== null}>
              Close
            </Button>
            <Button
              variant="secondary"
              busy={busyMode === 'check'}
              disabled={!file || busyMode !== null}
              onClick={() => {
                void runUpload(true);
              }}
            >
              Check file
            </Button>
            <Button
              variant="primary"
              busy={busyMode === 'import'}
              disabled={!file || busyMode !== null}
              onClick={() => {
                void runUpload(false);
              }}
            >
              Import
            </Button>
          </div>
        </div>
      }
    >
      <div className={styles.importControls}>
        <ErrorNote error={toErrorLike(error)} />
        <div className={styles.importRow}>
          <Select
            label="What are you importing?"
            value={kind}
            onChange={(event) => {
              const value = event.target.value;
              if (
                value === 'students' ||
                value === 'examiners' ||
                value === 'rooms' ||
                value === 'availability'
              ) {
                handleKindChange(value);
              }
            }}
          >
            {IMPORT_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </Select>
        </div>

        <div className={styles.fileInputWrap}>
          <label htmlFor="csv-import-file" className={styles.muted}>
            CSV file (UTF-8, up to 1 MB and 1,000 rows). Import examiners before students.
          </label>
          <input
            id="csv-import-file"
            type="file"
            accept=".csv,text/csv"
            className={styles.fileInput}
            onChange={(event) => {
              setFile(event.target.files?.[0] ?? null);
              setResult(null);
              setError(null);
            }}
          />
        </div>

        {result ? (
          <div
            role="status"
            className={[
              styles.importSummary,
              result.saved ? styles.importSummarySaved : '',
              hasErrors ? styles.importSummaryError : '',
            ]
              .filter(Boolean)
              .join(' ')}
          >
            {result.saved
              ? `Imported ${result.created} new and updated ${result.updated} existing.`
              : hasErrors
                ? `Nothing was saved. Fix ${result.errors.length} problem ${result.errors.length === 1 ? 'row' : 'rows'} and try again.`
                : `Check passed: ${result.created} new and ${result.updated} updates ready to import.`}
          </div>
        ) : null}

        {hasErrors && result ? (
          <div className={styles.issueSection}>
            <h3 className={styles.issueTitle}>Problems ({result.errors.length})</h3>
            <div className={styles.issueTableWrap}>
              <table className={styles.table}>
                <thead>
                  <tr>
                    <th scope="col">Line</th>
                    <th scope="col">Column</th>
                    <th scope="col">Message</th>
                  </tr>
                </thead>
                <tbody>
                  {result.errors.map((issue, idx) => (
                    <tr key={`${issue.line}-${issue.column ?? ''}-${idx}`}>
                      <td className={styles.dataCell}>{issue.line}</td>
                      <td className={styles.codeCell}>{issue.column ?? '—'}</td>
                      <td>{issue.message}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        ) : null}

        {hasWarnings && result ? (
          <div className={styles.issueSection}>
            <h3 className={styles.issueTitle}>Notes ({result.warnings.length})</h3>
            <div className={styles.issueTableWrap}>
              <table className={styles.table}>
                <thead>
                  <tr>
                    <th scope="col">Line</th>
                    <th scope="col">Column</th>
                    <th scope="col">Message</th>
                  </tr>
                </thead>
                <tbody>
                  {result.warnings.map((issue, idx) => (
                    <tr key={`${issue.line}-${issue.column ?? ''}-${idx}`}>
                      <td className={styles.dataCell}>{issue.line}</td>
                      <td className={styles.codeCell}>{issue.column ?? '—'}</td>
                      <td>{issue.message}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        ) : null}
      </div>
    </Dialog>
  );
}
