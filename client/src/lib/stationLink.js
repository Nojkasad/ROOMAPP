// What a station QR code contains: <APP_URL>/s/<slug> (server/src/lib/qr.js stationUrl).
// The scanner only needs the slug. The address in front is ignored on purpose: a code printed
// with http://localhost:8080 must still work in the cloud copy, and the other way round.
// Anything else (another website, javascript:, plain text) gives null, so the app never
// leaves for an address it found in a random QR code: it only opens /s/<slug> inside itself.

const STATION_PATH = /^\/s\/([A-Za-z0-9_-]{1,64})\/?$/;

export function parseStationSlug(text) {
  if (typeof text !== 'string') return null;
  let url;
  try {
    url = new URL(text.trim());
  } catch {
    return null; // not a link at all
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
  const match = STATION_PATH.exec(url.pathname);
  return match ? match[1] : null;
}
