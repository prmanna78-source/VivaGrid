import Link from 'next/link';
import { Empty } from '@/components/ui';

export default function NotFound() {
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
          backgroundColor: 'var(--sheet)',
          border: '1px solid var(--rule)',
        }}
      >
        <Empty
          title="Page not found"
          description="This page doesn't exist or the link has expired."
          actions={
            <>
              <Link href="/">Go to home</Link>
              <Link href="/rounds">Rounds</Link>
            </>
          }
        />
      </div>
    </main>
  );
}
