/**
 * The device-control screen's rules, tested where a person meets them.
 *
 * What this proves: the screen refuses a half-filled order before it is sent, the body it sends
 * carries the change and the router and nothing about how to get into the router, a queued order
 * is never described as if it had happened, and the routers.json snippet leaves the password as
 * a placeholder instead of asking for it here.
 *
 * What it does not prove: that a router accepts the change - nothing here has met a real router.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  commandSentence,
  commandTone,
  isWaiting,
  orderBody,
  orderProblem,
  routersJsonEntry,
} from '../../apps/web/lib/device-control.ts';

test('a rename needs a MAC that looks like one and a name', () => {
  const base = { kind: 'device_rename', deviceKey: 'router-1' };
  assert.match(orderProblem({ ...base, mac: '', name: 'x' }), /MAC address/);
  assert.match(orderProblem({ ...base, mac: 'not-a-mac', name: 'x' }), /looks like/);
  assert.match(orderProblem({ ...base, mac: 'AA:BB:CC:DD:EE:01', name: '   ' }), /new name/);
  assert.equal(orderProblem({ ...base, mac: 'aa-bb-cc-dd-ee-01', name: 'Cashier PC' }), null);
});

test('a Wi-Fi change needs something to change, and a key the router would accept', () => {
  const base = { kind: 'device_wifi', deviceKey: 'router-1' };
  assert.match(orderProblem(base), /network name, the password, or both/);
  assert.match(orderProblem({ ...base, wifiPassword: 'short' }), /at least 8/);
  assert.equal(orderProblem({ ...base, wifiPassword: 'long-enough' }), null);
  assert.equal(orderProblem({ ...base, ssid: 'Guest' }), null);
});

test('an order without a router is refused here, not by the API', () => {
  assert.match(
    orderProblem({ kind: 'device_rename', deviceKey: '  ', mac: 'AA:BB:CC:DD:EE:01', name: 'x' }),
    /Choose the router/,
  );
});

test('the body carries the change and the router, and no credentials', () => {
  const rename = orderBody({
    kind: 'device_rename',
    deviceKey: ' router-1 ',
    mac: 'AA:BB:CC:DD:EE:01',
    name: ' Cashier PC ',
  });
  assert.deepEqual(rename, { kind: 'device_rename', deviceKey: 'router-1', mac: 'AA:BB:CC:DD:EE:01', name: 'Cashier PC' });

  const wifi = orderBody({
    kind: 'device_wifi',
    deviceKey: 'router-1',
    ssid: 'Guest',
    wifiPassword: 'long-enough',
    wirelessInterface: 'wlan1',
  });
  assert.deepEqual(Object.keys(wifi).sort(), ['deviceKey', 'kind', 'ssid', 'wifiPassword', 'wirelessInterface']);
  assert.equal(Object.values(wifi).some((value) => String(value).includes('admin')), false);
});

test('a queued order is waiting, not done, and a failure carries the connector words', () => {
  assert.equal(isWaiting('queued'), true);
  assert.equal(isWaiting('delivered'), true);
  assert.equal(isWaiting('succeeded'), false);
  assert.equal(commandTone('succeeded'), 'ok');
  assert.equal(commandTone('failed'), 'bad');
  assert.equal(commandTone('queued'), 'waiting');

  assert.match(commandSentence({ kind: 'device_rename', status: 'queued' }), /waiting for the connector/);
  assert.match(
    commandSentence({ kind: 'device_wifi', status: 'failed', resultMessage: 'RouterOS refused PATCH: 404' }),
    /RouterOS refused PATCH: 404/,
  );
  assert.match(commandSentence({ kind: 'device_rename', status: 'expired' }), /Nothing was changed/);
});

test('the routers.json snippet keeps the password on the connector machine', () => {
  const entry = JSON.parse(
    routersJsonEntry({
      deviceKey: 'mikrotik-main',
      address: '192.168.88.1',
      vendor: 'MikroTik',
      model: 'hEX',
      driver: 'unknown',
    }),
  );

  assert.equal(entry.deviceKey, 'mikrotik-main');
  assert.equal(entry.baseUrl, 'https://192.168.88.1');
  assert.equal(entry.driverId, 'mikrotik-routeros');
  assert.match(entry.password, /connector machine/);
});
