import { fetchApiHealth } from '../lib/health';

export const dynamic = 'force-dynamic';

export default async function HomePage() {
  let apiStatus: string;
  let apiDetail = '';
  try {
    const health = await fetchApiHealth();
    apiStatus = health.data.status;
    apiDetail = `${health.data.service} @ ${health.data.timestamp}`;
  } catch {
    apiStatus = 'unreachable';
    apiDetail = 'Start the API (npm run dev:api) and check API_BASE_URL.';
  }

  return (
    <main>
      <h1>TechMap</h1>
      <p>
        API health: <strong>{apiStatus}</strong>
        {apiDetail ? (
          <>
            {' '}
            — <code>{apiDetail}</code>
          </>
        ) : null}
      </p>
      <p>Foundation Batch 1: web communicates with the independent API over HTTPS-ready HTTP (local dev).</p>
    </main>
  );
}
