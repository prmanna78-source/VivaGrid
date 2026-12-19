import { Suspense } from 'react';
import { HistoryPage } from '@/features/history/HistoryPage';

async function HistoryRouteInner({
  params,
}: {
  params: Promise<{ roundId: string }>;
}) {
  const { roundId } = await params;
  return <HistoryPage roundId={roundId} />;
}

export default function HistoryRoute({
  params,
}: {
  params: Promise<{ roundId: string }>;
}) {
  return (
    <Suspense fallback={null}>
      <HistoryRouteInner params={params} />
    </Suspense>
  );
}
