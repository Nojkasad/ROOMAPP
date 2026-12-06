// The scanner's link check: which QR contents count as a ROOMAPP station.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseStationSlug } from '../src/lib/stationLink.js';

test('station links: the slug is taken from /s/<slug>, whatever the address in front', () => {
  assert.equal(parseStationSlug('http://localhost:5173/s/Ab3_x-9QzKw'), 'Ab3_x-9QzKw');
  assert.equal(parseStationSlug('http://localhost:8080/s/demo-skalbykle'), 'demo-skalbykle');
  assert.equal(parseStationSlug('http://192.168.1.20:8080/s/demo-katinas'), 'demo-katinas');
  assert.equal(parseStationSlug('https://roomapp.onrender.com/s/demo-indaplove'), 'demo-indaplove');
});

test('station links: small variations still work (trailing slash, spaces, query)', () => {
  assert.equal(parseStationSlug('https://roomapp.onrender.com/s/demo-siuksles/'), 'demo-siuksles');
  assert.equal(parseStationSlug('  https://roomapp.onrender.com/s/demo-siuksles\n'), 'demo-siuksles');
  assert.equal(parseStationSlug('https://roomapp.onrender.com/s/demo-siuksles?x=1'), 'demo-siuksles');
});

test('not a station: other pages of the app, other sites, other schemes, plain text', () => {
  assert.equal(parseStationSlug('https://roomapp.onrender.com/h/1'), null);
  assert.equal(parseStationSlug('https://roomapp.onrender.com/'), null);
  assert.equal(parseStationSlug('https://example.com/s/'), null);
  assert.equal(parseStationSlug('https://example.com/s/a/b'), null);
  assert.equal(parseStationSlug('javascript:alert(1)//s/demo'), null);
  assert.equal(parseStationSlug('ftp://example.com/s/demo-katinas'), null);
  assert.equal(parseStationSlug('WIFI:S:namai;T:WPA;P:slaptas;;'), null);
  assert.equal(parseStationSlug('demo-skalbykle'), null);
  assert.equal(parseStationSlug(''), null);
  assert.equal(parseStationSlug(null), null);
});

test('not a station: a slug with characters a real slug never has', () => {
  assert.equal(parseStationSlug('https://example.com/s/%3Cscript%3E'), null);
  assert.equal(parseStationSlug('https://example.com/s/a.b'), null);
  assert.equal(parseStationSlug(`https://example.com/s/${'a'.repeat(65)}`), null);
});
