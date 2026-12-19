'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { useToast } from '@/components/ui/Toast';
import { ApiError, api } from '@/lib/api/client';
import type { components } from '@/lib/api/schema';
import { WordmarkCells } from './WordmarkCells';
import styles from './site.module.css';

type DemoOut = components['schemas']['DemoOut'];

export function SiteFooter() {
  const router = useRouter();
  const toast = useToast();
  const [busy, setBusy] = useState(false);

  async function handleDemo() {
    if (busy) {
      return;
    }
    setBusy(true);
    try {
      const result = await api<DemoOut>('/demo', { method: 'POST' });
      router.push(`/rounds/${result.round_id}`);
    } catch (error) {
      const message =
        error instanceof ApiError ? error.message : 'Could not start the demo round.';
      toast.push({ message, tone: 'correction', durationMs: 7000 });
      setBusy(false);
    }
  }

  return (
    <footer className={styles.footer}>
      <div className={styles.footerInner}>
        <div className={styles.footerTop}>
          <div>
            <p className={styles.footerColTitle}>VivaGrid</p>
            <p className={styles.footerStack}>
              Built with Next.js, FastAPI, PostgreSQL and OR-Tools CP-SAT. All times in IST.
            </p>
          </div>

          <div>
            <p className={styles.footerColTitle}>Sections</p>
            <ul className={styles.footerList}>
              <li>
                <a href="/#repair" className={styles.footerLink}>
                  How it repairs
                </a>
              </li>
              <li>
                <a href="/#reasons" className={styles.footerLink}>
                  Reasons
                </a>
              </li>
              <li>
                <a href="/#rules" className={styles.footerLink}>
                  Rules
                </a>
              </li>
              <li>
                <a href="/#solver" className={styles.footerLink}>
                  Solver
                </a>
              </li>
              <li>
                <a href="/#student-view" className={styles.footerLink}>
                  Private page
                </a>
              </li>
            </ul>
          </div>

          <div>
            <p className={styles.footerColTitle}>Product</p>
            <ul className={styles.footerList}>
              <li>
                <button
                  type="button"
                  className={styles.footerLinkButton}
                  disabled={busy}
                  onClick={() => {
                    void handleDemo();
                  }}
                >
                  {busy ? 'Opening demo' : 'Try the demo'}
                </button>
              </li>
              <li>
                <Link href="/sign-in" className={styles.footerLink}>
                  Coordinator sign in
                </Link>
              </li>
              <li>
                <a href="/api/docs" className={styles.footerLink}>
                  API docs
                </a>
              </li>
              <li>
                <a
                  href="https://github.com/pushpam2404/VivaGrid"
                  target="_blank"
                  rel="noreferrer"
                  className={styles.footerLink}
                >
                  GitHub
                </a>
              </li>
            </ul>
          </div>
        </div>

        <WordmarkCells />
      </div>
    </footer>
  );
}
