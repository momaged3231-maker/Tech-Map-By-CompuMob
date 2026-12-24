import type { NextRequest, NextResponse } from 'next/server';
import { proxySiteReport } from '../../../../lib/report-proxy';

/**
 * The same report as a downloadable PDF file.
 *
 * A separate route rather than a query flag so the address ends in .pdf: that is what
 * makes a browser and a downloads folder treat it as a file, and it is the link a
 * client can be sent.
 */
export async function GET(
  request: NextRequest,
  context: { params: Promise<{ siteId: string }> },
): Promise<NextResponse> {
  const { siteId } = await context.params;
  return proxySiteReport(request, siteId, 'pdf');
}
