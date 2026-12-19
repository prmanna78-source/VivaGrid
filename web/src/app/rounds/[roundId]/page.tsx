import { Suspense } from 'react';
import { TimetableWorkspace } from '@/features/timetable/TimetableWorkspace';

async function RoundTimetableInner({
  params,
}: {
  params: Promise<{ roundId: string }>;
}) {
  const { roundId } = await params;
  return <TimetableWorkspace roundId={roundId} />;
}

export default function RoundTimetablePage({
  params,
}: {
  params: Promise<{ roundId: string }>;
}) {
  return (
    <Suspense fallback={<div style={{ minHeight: '480px' }} />}>
      <RoundTimetableInner params={params} />
    </Suspense>
  );
}
