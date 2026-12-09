import { Router } from 'express';
import { requireAuth } from '../middleware/auth.js';
import { findMembership, requireRole } from '../middleware/membership.js';
import { HttpError } from '../lib/httpError.js';
import { stationUrl, toQrSvg } from '../lib/qr.js';
import {
  findStationBySlug,
  getStationPage,
  advanceStation,
  undoStation,
  updateStation,
  deleteStation,
} from '../services/stations.js';

// Mounted at /api/stations in app.js. These routes use the QR slug instead of a household ID.
export const stationsRouter = Router();

stationsRouter.use(requireAuth);

// The tenant check for slug routes: find the station, then the same membership check as the household routes.
// Unknown slug and "not your household" give the same 404.
async function requireStationAccess(req, res, next) {
  const station = await findStationBySlug(req.params.slug);
  const membership = station && (await findMembership(req.user.id, station.householdId));
  if (!membership) throw new HttpError(404, 'Stotelė nerasta');
  req.station = station;
  req.membership = membership; // the role decides who may undo someone else's action
  next();
}

// What scanning the QR code opens: current state, next state, last 5 changes.
stationsRouter.get('/:slug', requireStationAccess, async (req, res) => {
  res.json({ station: await getStationPage(req.station) });
});

// "Next" button. Body: { version } - the version the client saw.
stationsRouter.post('/:slug/advance', requireStationAccess, async (req, res) => {
  res.json({ station: await advanceStation(req.user.id, req.station, req.body) });
});

// "Undo" button. Body: { eventId, version }. Allowed within the household's undo window,
// for the person who did the action or the OWNER (rules in domain/stationEngine.js planUndo).
stationsRouter.post('/:slug/undo', requireStationAccess, async (req, res) => {
  const actor = { userId: req.user.id, role: req.membership.role };
  res.json({ station: await undoStation(actor, req.station, req.body) });
});

// Edit name, icon and cycle (OWNER only). Body: { version, name, icon, states: [{ id?, name }] }.
stationsRouter.patch('/:slug', requireStationAccess, requireRole('OWNER'), async (req, res) => {
  res.json({ station: await updateStation(req.station, req.body) });
});

// Delete the station with its history (OWNER only).
stationsRouter.delete('/:slug', requireStationAccess, requireRole('OWNER'), async (req, res) => {
  await deleteStation(req.station);
  res.status(204).end();
});

// The QR image for printing. <img src="/api/stations/<slug>/qr"> works because the cookie is sent along.
stationsRouter.get('/:slug/qr', requireStationAccess, async (req, res) => {
  res.type('image/svg+xml').send(await toQrSvg(stationUrl(req.station.publicSlug)));
});
