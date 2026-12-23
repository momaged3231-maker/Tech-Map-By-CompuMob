import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadApiEnv, loadEnvFile } from './env';

describe('loadEnvFile', () => {
  const dir = mkdtempSync(join(tmpdir(), 'techmap-env-'));
  const file = join(dir, '.env');

  afterEach(() => {
    delete process.env.API_PORT;
    delete process.env.CORS_ORIGINS;
  });

  afterAll(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  it('loads a value from the env file into the API env schema', () => {
    delete process.env.API_PORT;
    delete process.env.CORS_ORIGINS;
    writeFileSync(file, 'API_PORT=4321\nCORS_ORIGINS=http://localhost:1234\n');
    loadEnvFile(file);
    const env = loadApiEnv();
    expect(env.API_PORT).toBe(4321);
    expect(env.CORS_ORIGINS).toBe('http://localhost:1234');
  });

  it('does not override a value already present in the environment', () => {
    process.env.API_PORT = '5555';
    writeFileSync(file, 'API_PORT=4321\n');
    loadEnvFile(file);
    expect(loadApiEnv().API_PORT).toBe(5555);
  });

  it('is a no-op when the env file is missing', () => {
    expect(() => loadEnvFile(join(dir, 'missing.env'))).not.toThrow();
  });
});
