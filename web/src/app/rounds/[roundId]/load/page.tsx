import { Suspense } from 'react';
import { LoadPage } from '@/features/load/LoadPage';

async function LoadRouteInner({
  params,
}: {
  params: Promise<{ roundId: string }>;
}) {
  const { roundId } = await params;
  return <LoadPage roundId={roundId} />;
}

export default function LoadRoute({
  params,
}: {
  params: Promise<{ roundId: string }>;
}) {
  return (
    <Suspense fallback={null}>
      <LoadRouteInner params={params} />
    </Suspense>
  );
}
