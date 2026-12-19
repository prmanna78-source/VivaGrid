'use client';

import Link from 'next/link';
import { Button, ErrorNote } from '@/components/ui';

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <main
      style={{
        minHeight: '100vh',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '32px 16px',
        backgroundColor: 'var(--desk)',
      }}
    >
      <div
        style={{
          width: '100%',
          maxWidth: 480,
          padding: 24,
          backgroundColor: 'var(--sheet)',
          border: '1px solid var(--rule)',
          display: 'flex',
          flexDirection: 'column',
          gap: 16,
        }}
      >
        <h1 style={{ fontFamily: 'var(--font-data)', fontSize: '1.5rem', fontWeight: 600 }}>
          Something went wrong
        </h1>
        <ErrorNote
          error={{
            message: error.message || 'An unexpected error stopped this page from loading.',
            requestId: error.digest ?? null,
          }}
        />
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <Button variant="primary" onClick={reset}>
            Try again
          </Button>
          <Link href="/">Go to home</Link>
        </div>
      </div>
    </main>
  );
}
