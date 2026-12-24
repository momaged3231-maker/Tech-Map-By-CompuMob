import type { ReactNode } from 'react';
import { AppShell } from '@/components/app-shell';

/**
 * Every product route renders inside the one frame.
 *
 * The routes live in this group so the frame is not something a screen can forget: a new
 * screen dropped in here inherits the sidebar, the search and the breadcrumbs, and the
 * sign-in and recovery screens stay outside it where they belong.
 */
export default function ProductLayout({ children }: { children: ReactNode }) {
  return <AppShell>{children}</AppShell>;
}
