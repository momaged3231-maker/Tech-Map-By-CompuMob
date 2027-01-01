import { redirect } from 'next/navigation';

/**
 * Device control is no longer a screen of its own.
 *
 * It asked for a site and then showed that site's router, which is exactly what the site's
 * Router tab does with the site already known. The route stays and sends a bookmark to the
 * list of sites, so nobody lands on a page that does nothing.
 */
export default function DeviceControlPage() {
  redirect('/sites');
}
