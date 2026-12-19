import { Suspense } from 'react';
import type { ReactNode } from 'react';
import { RoundShell } from '@/components/app/RoundShell';

async function RoundLayoutInner({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ roundId: string }>;
}) {
  const { roundId } = await params;
  return <RoundShell roundId={roundId}>{children}</RoundShell>;
}

export default function RoundLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ roundId: string }>;
}) {
  return (
    <Suspense fallback={<div style={{ minHeight: '100vh', backgroundColor: 'var(--desk)' }} />}>
      <RoundLayoutInner params={params}>{children}</RoundLayoutInner>
    </Suspense>
  );
}
