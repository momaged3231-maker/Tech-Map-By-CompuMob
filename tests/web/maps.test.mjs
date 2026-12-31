/**
 * The Maps link the customer screen offers. No key, no embedded map: a URL and nothing else.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mapsHref } from '../../apps/web/lib/maps.ts';

test('coordinates win, because they are the pin', () => {
  assert.equal(
    mapsHref({ locationText: '12 Nile Street', latitude: 24.7136, longitude: 46.6753 }),
    'https://www.google.com/maps?q=24.7136,46.6753',
  );
});

test('an address becomes a search for that address', () => {
  assert.equal(
    mapsHref({ locationText: '12 Nile Street, Luxor', latitude: null, longitude: null }),
    `https://www.google.com/maps?q=${encodeURIComponent('12 Nile Street, Luxor')}`,
  );
});

test('a pasted Maps link opens as itself', () => {
  const link = 'https://maps.app.goo.gl/abc123';
  assert.equal(mapsHref({ locationText: link, latitude: null, longitude: null }), link);
});

test('nothing recorded means no link at all', () => {
  assert.equal(mapsHref({ locationText: null, latitude: null, longitude: null }), null);
  assert.equal(mapsHref({ locationText: '   ', latitude: null, longitude: null }), null);
});
