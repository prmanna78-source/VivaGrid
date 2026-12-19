'use client';

import type { FormEvent } from 'react';
import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { SiteFooter } from '@/components/site/SiteFooter';
import { SiteHeader } from '@/components/site/SiteHeader';
import { Button, ErrorNote, Field } from '@/components/ui';
import { ApiError, api } from '@/lib/api/client';
import { useMe } from '@/lib/api/hooks';
import styles from './signIn.module.css';

export function SignInForm() {
  const router = useRouter();
  const { data: me } = useMe();
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) {
      return;
    }
    if (!password) {
      setError(new ApiError(400, 'EMPTY_PASSWORD', 'Enter the coordinator password.'));
      return;
    }

    setBusy(true);
    setError(null);
    try {
      await api<void>('/login', {
        method: 'POST',
        body: { password },
      });
      router.push('/rounds');
      router.refresh();
    } catch (error_: unknown) {
      if (error_ instanceof ApiError) {
        setError(error_);
      } else {
        setError(new ApiError(0, 'LOGIN_FAILED', 'Could not sign in. Try again.'));
      }
      setBusy(false);
    }
  }

  return (
    <div className={styles.page}>
      <SiteHeader />
      <main className={styles.main}>
        <div className={styles.sheet}>
          <div className={styles.titleBand}>
            <h1 className={styles.title}>Coordinator sign in</h1>
          </div>

          <div className={styles.bodyBand}>
            {me?.is_coordinator ? (
              <div className={styles.form}>
                <p className={styles.note}>You are already signed in as coordinator.</p>
                <div>
                  <Link href="/rounds" className={styles.inlineLink}>
                    Open rounds
                  </Link>
                </div>
              </div>
            ) : (
              <form
                className={styles.form}
                onSubmit={(event) => {
                  void handleSubmit(event);
                }}
                noValidate
              >
                <Field
                  label="Password"
                  type="password"
                  autoComplete="current-password"
                  value={password}
                  onChange={(event) => {
                    setPassword(event.target.value);
                    if (error) {
                      setError(null);
                    }
                  }}
                  error={error?.fields?.password ?? null}
                  required
                />

                {error ? <ErrorNote error={error} /> : null}

                <div>
                  <Button type="submit" variant="primary" size="large" busy={busy}>
                    {busy ? 'Signing in' : 'Sign in'}
                  </Button>
                </div>
              </form>
            )}

            <div className={styles.aside}>
              <p className={styles.note}>
                Don&apos;t have a coordinator password? Use{' '}
                <Link href="/" className={styles.inlineLink}>
                  Try the demo
                </Link>{' '}
                on the home page to explore a filled round for 24 hours.
              </p>
            </div>
          </div>
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}
