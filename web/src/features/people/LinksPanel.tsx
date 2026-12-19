'use client';

import { useMemo, useState } from 'react';
import useSWR from 'swr';
import { Copy, ExternalLink, RotateCcw } from 'lucide-react';
import { Button, Chip, Dialog, Empty, ErrorNote, Waiting, useToast } from '@/components/ui';
import { api } from '@/lib/api/client';
import { apiKeys } from '@/lib/api/hooks';
import type { Link } from '@/lib/api/types';
import { toErrorLike } from './helpers';
import styles from './people.module.css';

interface LinksPanelProps {
  roundId: string;
  search: string;
}

type KindFilter = 'all' | 'student' | 'examiner';

const KIND_FILTERS: Array<{ value: KindFilter; label: string }> = [
  { value: 'all', label: 'All' },
  { value: 'student', label: 'Students' },
  { value: 'examiner', label: 'Examiners' },
];

export function LinksPanel({ roundId, search }: LinksPanelProps) {
  const { push } = useToast();
  const { data, error, isLoading, mutate } = useSWR<Array<Link>, unknown>(
    apiKeys.links(roundId),
    (path: string) => api<Array<Link>>(path),
  );
  const [kindFilter, setKindFilter] = useState<KindFilter>('all');
  const [revokingTarget, setRevokingTarget] = useState<Link | null>(null);
  const [revokingBusy, setRevokingBusy] = useState(false);
  const [actionError, setActionError] = useState<unknown>(null);

  const filtered = useMemo(() => {
    const query = search.trim().toLowerCase();
    return (data ?? []).filter((item) => {
      if (kindFilter !== 'all' && item.kind !== kindFilter) {
        return false;
      }
      if (!query) {
        return true;
      }
      return (
        item.code.toLowerCase().includes(query) ||
        item.name.toLowerCase().includes(query)
      );
    });
  }, [data, kindFilter, search]);

  async function copyLink(item: Link) {
    try {
      await navigator.clipboard.writeText(item.url);
      push({ message: `Copied private link for ${item.name}.` });
    } catch {
      push({ message: 'Could not copy to clipboard.', tone: 'correction' });
    }
  }

  async function confirmRevoke() {
    if (!revokingTarget) {
      return;
    }
    setRevokingBusy(true);
    setActionError(null);
    const kindSegment = revokingTarget.kind === 'student' ? 'students' : 'examiners';
    try {
      const updated = await api<Link>(
        `/rounds/${roundId}/${kindSegment}/${revokingTarget.id}/link/revoke`,
        { method: 'POST' },
      );
      await mutate(
        (current) =>
          current
            ? current.map((row) =>
                row.kind === updated.kind && row.id === updated.id ? updated : row,
              )
            : [updated],
        { revalidate: false },
      );
      push({ message: `Replaced private link for ${revokingTarget.name}.` });
      setRevokingTarget(null);
    } catch (error_) {
      setActionError(error_);
    } finally {
      setRevokingBusy(false);
    }
  }

  return (
    <div>
      <div className={styles.linkFilters}>
        <div className={styles.filterGroup} role="group" aria-label="Filter private links">
          {KIND_FILTERS.map((filter) => {
            const active = kindFilter === filter.value;
            return (
              <Button
                key={filter.value}
                variant={active ? 'secondary' : 'quiet'}
                size="compact"
                className={active ? styles.filterButtonActive : undefined}
                aria-pressed={active}
                onClick={() => setKindFilter(filter.value)}
              >
                {filter.label}
              </Button>
            );
          })}
        </div>
        <span className={styles.muted}>
          Revoking a link makes the old address stop working and generates a new one.
        </span>
      </div>

      <ErrorNote error={toErrorLike(error ?? actionError)} />

      {isLoading ? (
        <Waiting label="Loading private links." />
      ) : filtered.length === 0 ? (
        <Empty
          title="No private links to show."
          description="Add active students or examiners to generate their private links."
        />
      ) : (
        <div className={styles.tableWrap}>
          <table className={styles.table}>
            <thead>
              <tr>
                <th scope="col">Code</th>
                <th scope="col">Name</th>
                <th scope="col">Role</th>
                <th scope="col">Private link</th>
                <th scope="col" className={styles.actionsCell}>
                  Actions
                </th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((item) => (
                <tr key={`${item.kind}-${item.id}`}>
                  <td className={styles.codeCell}>{item.code}</td>
                  <td className={styles.nameCell}>{item.name}</td>
                  <td>
                    <Chip tone="neutral">
                      {item.kind === 'student' ? 'Student' : 'Examiner'}
                    </Chip>
                  </td>
                  <td>
                    <span className={styles.linkUrl} title={item.url}>
                      {item.url}
                    </span>
                  </td>
                  <td className={styles.actionsCell}>
                    <div className={styles.rowActions}>
                      <Button
                        variant="secondary"
                        size="compact"
                        onClick={() => {
                          void copyLink(item);
                        }}
                      >
                        <Copy size={14} strokeWidth={1.5} aria-hidden="true" />
                        <span>Copy link</span>
                      </Button>
                      {item.whatsapp_url ? (
                        <a
                          href={item.whatsapp_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className={styles.toggleLabel}
                        >
                          <ExternalLink size={14} strokeWidth={1.5} aria-hidden="true" />
                          <span>WhatsApp</span>
                        </a>
                      ) : null}
                      <Button
                        variant="quiet"
                        size="compact"
                        onClick={() => {
                          setActionError(null);
                          setRevokingTarget(item);
                        }}
                      >
                        <RotateCcw size={14} strokeWidth={1.5} aria-hidden="true" />
                        <span>Revoke</span>
                      </Button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <Dialog
        open={Boolean(revokingTarget)}
        onClose={() => setRevokingTarget(null)}
        title="Revoke private link"
        footer={
          <div className={styles.dialogFooterEnd}>
            <Button
              variant="quiet"
              onClick={() => setRevokingTarget(null)}
              disabled={revokingBusy}
            >
              Cancel
            </Button>
            <Button
              variant="danger"
              busy={revokingBusy}
              onClick={() => {
                void confirmRevoke();
              }}
            >
              Revoke link
            </Button>
          </div>
        }
      >
        <ErrorNote error={toErrorLike(actionError)} />
        <p>
          Replace the private link for <strong>{revokingTarget?.name}</strong>? Their previous link
          will stop working immediately.
        </p>
      </Dialog>
    </div>
  );
}
