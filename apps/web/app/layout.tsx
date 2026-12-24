import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import './globals.css';

export const metadata: Metadata = {
  title: 'TechMap',
  description: 'TechMap by Compu Mob',
};

/**
 * The phone layout starts here: without this the browser lays the app out for a
 * desktop and scales it down, which is what makes text tiny and taps miss.
 * Zoom is left enabled on purpose - a reader who needs to zoom must be able to.
 */
export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  themeColor: '#ffffff',
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
