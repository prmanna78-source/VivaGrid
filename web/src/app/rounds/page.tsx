import type { Metadata } from 'next';
import { Suspense } from 'react';
import { Waiting } from '@/components/ui';
import { RoundsListView } from '@/features/rounds/RoundsListView';

export const metadata: Metadata = {
  title: 'Rounds | VivaGrid',
};

export default function RoundsPage() {
  return (
    <Suspense fallback={<Waiting label="Loading rounds." />}>
      <RoundsListView />
    </Suspense>
  );
}
