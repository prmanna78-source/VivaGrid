'use client';

import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import useSWR from 'swr';
import { ChevronDown, Menu, X } from 'lucide-react';
import { DemoButton } from '@/components/site/DemoButton';
import { Empty } from '@/components/ui/Empty';
import { ErrorNote } from '@/components/ui/ErrorNote';
import { api } from '@/lib/api/client';
import type { ApiError } from '@/lib/api/client';
import type { components } from '@/lib/api/schema';
import styles from './app.module.css';

type RoundDetail = components['schemas']['RoundDetail'];
type RoundOut = components['schemas']['RoundOut'];
type RoundRequest = components['schemas']['RoundRequest'];
type EmailStatusOut = components['schemas']['EmailStatusOut'];

function formatCountdown(expiresAt: string, nowMs: number): string {
  const diffMs = Math.max(0, new Date(expiresAt).getTime() - nowMs);
  const totalMinutes = Math.floor(diffMs / 60_000);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  return `${hours} h ${minutes} min`;
}

export function RoundShell({ roundId, children }: { roundId: string; children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const [menuOpen, setMenuOpen] = useState(false);
  const [switcherOpen, setSwitcherOpen] = useState(false);
  const [nowMs, setNowMs] = useState<number | null>(null);
  const switcherRef = useRef<HTMLDivElement>(null);

  const { data: round, error: roundError } = useSWR<RoundDetail, ApiError>(
    `/rounds/${roundId}`,
    () => api<RoundDetail>(`/rounds/${roundId}`),
  );
  const { data: rounds } = useSWR<Array<RoundOut>>(
    round ? '/rounds' : null,
    () => api<Array<RoundOut>>('/rounds'),
  );
  const { data: requests } = useSWR<Array<RoundRequest>>(
    round ? `/rounds/${roundId}/requests` : null,
    () => api<Array<RoundRequest>>(`/rounds/${roundId}/requests`),
  );
  const { data: emailStatus } = useSWR<EmailStatusOut>(
    round ? `/rounds/${roundId}/emails` : null,
    () => api<EmailStatusOut>(`/rounds/${roundId}/emails`),
  );

  useEffect(() => {
    if (!round?.is_demo || !round.expires_at) {
      return;
    }
    const immediate = window.setTimeout(() => setNowMs(Date.now()), 0);
    const interval = window.setInterval(() => setNowMs(Date.now()), 30_000);
    return () => {
      window.clearTimeout(immediate);
      window.clearInterval(interval);
    };
  }, [round?.is_demo, round?.expires_at]);

  useEffect(() => {
    if (!switcherOpen) {
      return;
    }
    function onDocClick(event: MouseEvent) {
      if (switcherRef.current && !event.composedPath().includes(switcherRef.current)) {
        setSwitcherOpen(false);
      }
    }
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setSwitcherOpen(false);
      }
    }
    document.addEventListener('mousedown', onDocClick);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onDocClick);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [switcherOpen]);

  const openRequests = requests?.filter((req) => req.status === 'open').length ?? 0;
  const pendingEmails = (emailStatus?.waiting ?? 0) + (emailStatus?.failed.length ?? 0);
  const noticesCount = openRequests + pendingEmails;

  const navItems = [
    { href: `/rounds/${roundId}`, label: 'Timetable', exact: true },
    { href: `/rounds/${roundId}/people`, label: 'People and rooms' },
    { href: `/rounds/${roundId}/load`, label: 'Load' },
    { href: `/rounds/${roundId}/compare`, label: 'Compare' },
    { href: `/rounds/${roundId}/history`, label: 'History' },
    {
      href: `/rounds/${roundId}/notices`,
      label: 'Notices',
      count: noticesCount > 0 ? noticesCount : undefined,
    },
  ];

  async function handleSignOut() {
    await api('/logout', { method: 'POST' }).catch(() => null);
    router.push('/');
  }

  return (
    <div className={styles.shell}>
      <header className={styles.header}>
        <div className={styles.headerInner}>
          <div className={styles.left}>
            <Link href={round?.is_demo ? '/' : '/rounds'} className={styles.brand}>
              VivaGrid
            </Link>

            <div className={styles.roundSwitchWrap} ref={switcherRef}>
              <button
                type="button"
                className={styles.roundButton}
                aria-expanded={switcherOpen}
                aria-haspopup="menu"
                onClick={() => setSwitcherOpen((open) => !open)}
              >
                <span className={styles.roundName}>{round?.name ?? 'Round'}</span>
                <ChevronDown size={14} strokeWidth={1.5} aria-hidden="true" />
              </button>
              {switcherOpen ? (
                <div className={styles.roundPopover} role="menu">
                  {(rounds ?? []).map((item) => (
                    <Link
                      key={item.id}
                      href={`/rounds/${item.id}`}
                      role="menuitem"
                      className={[
                        styles.roundOption,
                        item.id === roundId ? styles.roundOptionActive : '',
                      ]
                        .filter(Boolean)
                        .join(' ')}
                      onClick={() => setSwitcherOpen(false)}
                    >
                      <span className={styles.roundName}>{item.name}</span>
                    </Link>
                  ))}
                  {!round?.is_demo ? (
                    <>
                      <div className={styles.roundOptionDivider} />
                      <Link
                        href="/rounds"
                        role="menuitem"
                        className={styles.roundOption}
                        onClick={() => setSwitcherOpen(false)}
                      >
                        All rounds
                      </Link>
                    </>
                  ) : null}
                </div>
              ) : null}
            </div>
          </div>

          <nav className={styles.nav} aria-label="Round navigation">
            {navItems.map((item) => {
              const active = item.exact
                ? pathname === item.href
                : pathname === item.href || pathname.startsWith(`${item.href}/`);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={[styles.navItem, active ? styles.navItemActive : '']
                    .filter(Boolean)
                    .join(' ')}
                >
                  <span>{item.label}</span>
                  {item.count !== undefined ? (
                    <span className={styles.navCount}>({item.count})</span>
                  ) : null}
                </Link>
              );
            })}
          </nav>

          <div className={styles.right}>
            <button
              type="button"
              className={styles.signOut}
              onClick={() => {
                void handleSignOut();
              }}
            >
              Sign out
            </button>
            <button
              type="button"
              className={styles.menuToggle}
              aria-expanded={menuOpen}
              aria-controls="round-mobile-nav"
              aria-label={menuOpen ? 'Close navigation' : 'Open navigation'}
              onClick={() => setMenuOpen((open) => !open)}
            >
              {menuOpen ? (
                <X size={16} strokeWidth={1.5} aria-hidden="true" />
              ) : (
                <Menu size={16} strokeWidth={1.5} aria-hidden="true" />
              )}
            </button>
          </div>
        </div>

        {menuOpen ? (
          <nav id="round-mobile-nav" className={styles.mobileNav} aria-label="Round navigation">
            {navItems.map((item) => {
              const active = item.exact
                ? pathname === item.href
                : pathname === item.href || pathname.startsWith(`${item.href}/`);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={[styles.mobileNavItem, active ? styles.mobileNavItemActive : '']
                    .filter(Boolean)
                    .join(' ')}
                  onClick={() => setMenuOpen(false)}
                >
                  {item.label}
                  {item.count !== undefined ? ` (${item.count})` : ''}
                </Link>
              );
            })}
          </nav>
        ) : null}
      </header>

      {round?.is_demo && round.expires_at ? (
        <div className={styles.demoStrip}>
          {nowMs !== null
            ? `This is a demo round with fictional data. It is deleted in ${formatCountdown(round.expires_at, nowMs)}.`
            : 'This is a demo round with fictional data. Demos last 24 hours.'}
        </div>
      ) : null}

      <main className={styles.main}>
        <div className={styles.sheet}>
          {roundError ? (
            <div className={styles.sheetError}>
              {roundError.status === 404 || roundError.status === 401 ? (
                <Empty
                  title={
                    roundError.status === 404
                      ? 'This demo has ended. Demos last 24 hours.'
                      : 'Sign in or start a demo to open this round.'
                  }
                  description={roundError.message}
                  actions={
                    <>
                      <DemoButton label="Start a new demo" />
                      <Link href="/sign-in">Coordinator sign in</Link>
                    </>
                  }
                />
              ) : (
                <ErrorNote error={roundError} />
              )}
            </div>
          ) : (
            children
          )}
        </div>
      </main>

      <footer className={styles.footer}>
        <span>VivaGrid. All times IST.</span>
        <div className={styles.footerLinks}>
          <a href="/api/docs" className={styles.footerLink}>
            API docs
          </a>
          <a
            href="https://github.com/pushpam2404/VivaGrid"
            target="_blank"
            rel="noreferrer"
            className={styles.footerLink}
          >
            GitHub
          </a>
        </div>
      </footer>
    </div>
  );
}
