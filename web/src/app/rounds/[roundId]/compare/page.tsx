import { Suspense } from 'react';
import { ComparePage } from '@/features/compare/ComparePage';

async function CompareRouteInner({
  params,
}: {
  params: Promise<{ roundId: string }>;
}) {
  const { roundId } = await params;
  return <ComparePage roundId={roundId} />;
}

export default function CompareRoute({
  params,
}: {
  params: Promise<{ roundId: string }>;
}) {
  return (
    <Suspense fallback={null}>
      <CompareRouteInner params={params} />
    </Suspense>
  );
}
