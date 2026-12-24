import Link from 'next/link';

/**
 * The page for an address that does not exist.
 *
 * The framework's default is a bare "404 | This page could not be found." with no
 * way back, which reads like the app broke. This says what happened and offers the
 * two places people actually want: the list they came from and the way in.
 */
export default function NotFound() {
  return (
    <main>
      <h1>That page does not exist</h1>
      <p>
        The address may be out of date, or the thing it pointed at may have been archived.
        Nothing was changed.
      </p>
      <p>
        <Link href="/sites">Sites</Link> · <Link href="/customers">Customers</Link> ·{' '}
        <Link href="/audit">Activity</Link>
      </p>
    </main>
  );
}
