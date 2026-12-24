import type { NextRequest, NextResponse } from 'next/server';
import { proxySiteReport } from '../../../../lib/report-proxy';

/**
 * Serves the printable site report on the web origin, so the page opens in a new tab
 * and prints. The auth, caching and failure handling live in the shared proxy.
 */
export async function GET(
  request: NextRequest,
  context: { params: Promise<{ siteId: string }> },
): Promise<NextResponse> {
  const { siteId } = await context.params;
  return proxySiteReport(request, siteId, 'html');
}
