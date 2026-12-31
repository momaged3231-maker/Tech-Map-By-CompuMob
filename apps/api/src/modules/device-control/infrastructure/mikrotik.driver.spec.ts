import { createServer, type Server } from 'node:http';
import { MikrotikDriver, normaliseMac } from './mikrotik.driver';

/**
 * These tests stand a small HTTP server in for a MikroTik router and check the requests the
 * driver actually sends: the paths, the bodies, and that the password only ever appears in the
 * Authorization header. They do not prove RouterOS accepts them - that needs a real router.
 */
describe('MikrotikDriver', () => {
  let server: Server;
  let basePort: number;
  const seen: { method: string; url: string; auth: string | undefined; body: string }[] = [];
  let leases: { '.id': string; 'mac-address': string }[];
  let wireless: { '.id': string; name: string; 'security-profile': string }[];
  let profiles: { '.id': string; name: string }[];

  beforeAll(async () => {
    server = createServer((request, response) => {
      let body = '';
      request.on('data', (chunk) => (body += chunk));
      request.on('end', () => {
        seen.push({
          method: request.method ?? '',
          url: request.url ?? '',
          auth: request.headers.authorization,
          body,
        });
        const path = (request.url ?? '').replace(/^\/rest/, '');
        response.setHeader('Content-Type', 'application/json');
        if (path === '/ip/dhcp-server/lease' && request.method === 'GET') {
          response.end(JSON.stringify(leases));
          return;
        }
        if (path.startsWith('/ip/dhcp-server/lease/')) {
          response.end('{}');
          return;
        }
        if (path === '/interface/wireless' && request.method === 'GET') {
          response.end(JSON.stringify(wireless));
          return;
        }
        if (path.startsWith('/interface/wireless/security-profiles')) {
          if (request.method === 'GET') {
            response.end(JSON.stringify(profiles));
            return;
          }
          response.end('{}');
          return;
        }
        if (path.startsWith('/interface/wireless/')) {
          response.end('{}');
          return;
        }
        response.statusCode = 404;
        response.end('{"detail":"not found"}');
      });
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const address = server.address();
    basePort = typeof address === 'object' && address ? address.port : 0;
  });

  afterAll(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  beforeEach(() => {
    seen.length = 0;
    leases = [{ '.id': '*1', 'mac-address': 'AA:BB:CC:DD:EE:01' }];
    wireless = [{ '.id': '*2', name: 'wlan1', 'security-profile': 'profile1' }];
    profiles = [{ '.id': '*3', name: 'profile1' }];
  });

  const driver = new MikrotikDriver();
  const target = () => ({
    scheme: 'http' as const,
    host: `127.0.0.1:${basePort}`,
    username: 'admin',
    password: 'router-secret',
  });

  it('writes the new name onto the lease with that MAC', async () => {
    await driver.renameDevice({ ...target(), mac: 'aa-bb-cc-dd-ee-01', name: 'Cashier PC' });

    expect(seen.map((entry) => `${entry.method} ${entry.url}`)).toEqual([
      'GET /rest/ip/dhcp-server/lease',
      'PATCH /rest/ip/dhcp-server/lease/*1',
    ]);
    const patch = seen[1]!;
    expect(JSON.parse(patch.body)).toEqual({ comment: 'Cashier PC' });
    expect(patch.auth).toBe(`Basic ${Buffer.from('admin:router-secret').toString('base64')}`);
    expect(patch.body).not.toContain('router-secret');
    expect(patch.url).not.toContain('router-secret');
  });

  it('changes the SSID on the interface and the key on its security profile', async () => {
    await driver.setWifi({
      ...target(),
      wirelessInterface: null,
      ssid: 'CompuMob Guest',
      wifiPassword: 'new-wifi-secret',
    });

    expect(seen.map((entry) => `${entry.method} ${entry.url}`)).toEqual([
      'GET /rest/interface/wireless',
      'PATCH /rest/interface/wireless/*2',
      'GET /rest/interface/wireless/security-profiles',
      'PATCH /rest/interface/wireless/security-profiles/*3',
    ]);
    expect(JSON.parse(seen[1]!.body)).toEqual({ ssid: 'CompuMob Guest' });
    expect(JSON.parse(seen[3]!.body)).toEqual({ 'wpa2-pre-shared-key': 'new-wifi-secret' });
    // The Wi-Fi key travels in the body of one request and nowhere else.
    expect(seen.filter((entry) => entry.body.includes('new-wifi-secret'))).toHaveLength(1);
  });

  it('normalises MAC addresses so the same machine matches however it is written', () => {
    expect(normaliseMac('aa-bb-cc-dd-ee-01')).toBe('AA:BB:CC:DD:EE:01');
    expect(normaliseMac(' AA:BB:CC:DD:EE:01 ')).toBe('AA:BB:CC:DD:EE:01');
  });
});
