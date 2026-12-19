import { Sofia_Sans, Sofia_Sans_Extra_Condensed, Sofia_Sans_Semi_Condensed } from 'next/font/google';

export const displayFont = Sofia_Sans_Extra_Condensed({
  subsets: ['latin'],
  weight: '700',
  variable: '--font-display-face',
  display: 'swap',
});

export const uiFont = Sofia_Sans({
  subsets: ['latin'],
  weight: ['400', '500', '600'],
  variable: '--font-ui-face',
  display: 'swap',
});

export const dataFont = Sofia_Sans_Semi_Condensed({
  subsets: ['latin'],
  weight: ['500', '600'],
  variable: '--font-data-face',
  display: 'swap',
});
