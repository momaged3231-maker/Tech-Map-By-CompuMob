import { NextResponse } from 'next/server';
import { fetchApiHealth } from '../../../lib/health';

export const dynamic = 'force-dynamic';

/**
 * Whether this deployment can reach its API, from the server that serves the pages.
 *
 * The front page used to carry this as a line of text, which told a customer nothing and
 * made the product look unfinished. It belongs here: a probe for a deployment check or an
 * uptime monitor, answering 503 when the API cannot be reached, so a monitor sees a failure
 * rather than a page that looks fine.
 */
export async function GET(): Promise<NextResponse> {
  const headers = { 'cache-control': 'no-store' };

  try {
    const health = await fetchApiHealth();
    return NextResponse.json({ web: 'ok', api: health.data }, { status: 200, headers });
  } catch {
    return NextResponse.json({ web: 'ok', api: null }, { status: 503, headers });
  }
}
