'use client';

import { useState } from 'react';
import Link from 'next/link';
import { Menu, X } from 'lucide-react';
import { ErrorNote } from '@/components/ui/ErrorNote';
import type { ApiError } from '@/lib/api/client';
import { DemoButton } from './DemoButton';
import styles from './site.module.css';

const NAV_ITEMS = [
  { href: '/#repair', label: 'How it repairs' },
  { href: '/#rules', label: 'Rules' },
  { href: '/#solver', label: 'Solver' },
  { href: 'https://github.com/pushpam2404/VivaGrid', label: 'Source', external: true },
];

export function SiteHeader() {
  const [menuOpen, setMenuOpen] = useState(false);
  const [demoError, setDemoError] = useState<ApiError | null>(null);

  return (
    <header className={styles.header}>
      <div className={styles.headerInner}>
        <div className={styles.brandCell}>
          <Link href="/" className={styles.wordmark}>
            VivaGrid
          </Link>
        </div>

        <nav className={styles.nav} aria-label="Sections">
          {NAV_ITEMS.map((item) =>
            item.external ? (
              <a
                key={item.href}
                href={item.href}
                target="_blank"
                rel="noreferrer"
                className={styles.navLink}
              >
                {item.label}
              </a>
            ) : (
              <a key={item.href} href={item.href} className={styles.navLink}>
                {item.label}
              </a>
            ),
          )}
        </nav>

        <div className={styles.actionsCell}>
          <Link href="/sign-in" className={styles.signInLink}>
            Coordinator sign in
          </Link>
          <DemoButton onError={setDemoError} />
        </div>

        <button
          type="button"
          className={styles.menuToggle}
          aria-expanded={menuOpen}
          aria-controls="site-mobile-menu"
          aria-label={menuOpen ? 'Close menu' : 'Open menu'}
          onClick={() => setMenuOpen((open) => !open)}
        >
          {menuOpen ? (
            <X size={18} strokeWidth={1.5} aria-hidden="true" />
          ) : (
            <Menu size={18} strokeWidth={1.5} aria-hidden="true" />
          )}
        </button>
      </div>

      {menuOpen ? (
        <div id="site-mobile-menu" className={styles.mobileMenu}>
          {NAV_ITEMS.map((item) =>
            item.external ? (
              <a
                key={item.href}
                href={item.href}
                target="_blank"
                rel="noreferrer"
                className={styles.mobileLink}
                onClick={() => setMenuOpen(false)}
              >
                {item.label}
              </a>
            ) : (
              <a
                key={item.href}
                href={item.href}
                className={styles.mobileLink}
                onClick={() => setMenuOpen(false)}
              >
                {item.label}
              </a>
            ),
          )}
          <div className={styles.mobileActions}>
            <Link
              href="/sign-in"
              className={styles.mobileLink}
              onClick={() => setMenuOpen(false)}
            >
              Coordinator sign in
            </Link>
            <DemoButton size="large" onError={setDemoError} />
          </div>
        </div>
      ) : null}

      {demoError ? (
        <div className={styles.demoErrorFloat}>
          <ErrorNote error={demoError} />
        </div>
      ) : null}
    </header>
  );
}
