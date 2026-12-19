import type { Metadata } from 'next';
import { Suspense } from 'react';
import { Waiting } from '@/components/ui';
import { PrivatePageView } from '@/features/private/PrivatePageView';

export const metadata: Metadata = {
  title: 'Your viva | VivaGrid',
  robots: { index: false, follow: false },
};

export default function PrivatePage() {
  return (
    <Suspense fallback={<Waiting label="Loading your page." />}>
      <PrivatePageView />
    </Suspense>
  );
}
