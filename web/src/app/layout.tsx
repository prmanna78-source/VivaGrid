import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import { ToastProvider } from '@/components/ui/Toast';
import { siteFont } from './fonts';
import { SmoothScroll } from '@/components/site/SmoothScroll';
import './globals.css';

export const metadata: Metadata = {
  description:
    'VivaGrid places every student with two examiners and a room, explains anyone it cannot place, and repairs the timetable by moving as few bookings as it can.',
  title: 'VivaGrid',
  other: {
    'darkreader-lock': 'true',
  },
};

export const viewport: Viewport = {
  colorScheme: 'only light',
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html
      lang="en-IN"
      className={siteFont.variable}
    >
      <body>
        <SmoothScroll />
        <ToastProvider>{children}</ToastProvider>
      </body>
    </html>
  );
}
