import { Suspense } from 'react';
import { Waiting } from '@/components/ui';
import { PeoplePage } from '@/features/people/PeoplePage';

async function PeoplePageInner({
  params,
}: {
  params: Promise<{ roundId: string }>;
}) {
  const { roundId } = await params;
  return <PeoplePage roundId={roundId} />;
}

export default function RoundPeoplePage({
  params,
}: {
  params: Promise<{ roundId: string }>;
}) {
  return (
    <Suspense fallback={<Waiting label="Loading people and rooms." />}>
      <PeoplePageInner params={params} />
    </Suspense>
  );
}
