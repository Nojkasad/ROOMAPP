import { Router } from 'express';
import { requireAuth } from '../middleware/auth.js';
import { requireMembership, requireRole } from '../middleware/membership.js';
import {
  createHousehold,
  listHouseholds,
  joinHousehold,
  getHouseholdDetails,
  regenerateInviteCode,
  updateSettings,
  leaveHousehold,
} from '../services/households.js';
import { createStation, listStations, listHouseholdEvents } from '../services/stations.js';

// Mounted at /api/households in app.js.
export const householdsRouter = Router();

// Every household route needs a logged-in user.
householdsRouter.use(requireAuth);

// My households (only the ones I'm a member of).
householdsRouter.get('/', async (req, res) => {
  res.json({ households: await listHouseholds(req.user.id) });
});

// Create a household; I become OWNER.
householdsRouter.post('/', async (req, res) => {
  res.status(201).json({ household: await createHousehold(req.user.id, req.body) });
});

// Join with an invite code.
householdsRouter.post('/join', async (req, res) => {
  res.json({ household: await joinHousehold(req.user.id, req.body) });
});

// One household: members + invite code. requireMembership = the tenant check.
householdsRouter.get('/:householdId', requireMembership, async (req, res) => {
  res.json({ household: await getHouseholdDetails(req.membership.householdId, req.membership.role) });
});

// New invite code; old codes and QR photos stop working. OWNER only.
householdsRouter.post('/:householdId/invite-code', requireMembership, requireRole('OWNER'), async (req, res) => {
  res.json(await regenerateInviteCode(req.membership.householdId));
});

// Household settings (client configuration), e.g. { undoWindowSeconds: 120 }. OWNER only:
// a MEMBER gets 403 and nothing changes. Members read the values from GET /:householdId.
householdsRouter.patch('/:householdId/settings', requireMembership, requireRole('OWNER'), async (req, res) => {
  res.json({ settings: await updateSettings(req.membership.householdId, req.body) });
});

// Leave the household. Any member may. Answer: { householdDeleted, newOwnerId }
// (the rules for the OWNER and the last member are in services/households.js leaveHousehold).
householdsRouter.post('/:householdId/leave', requireMembership, async (req, res) => {
  res.json(await leaveHousehold(req.user.id, req.membership.householdId));
});

// Stations of a household. Body for POST: { name, states: ["Nešvarūs", "Plauna", "Švarūs"], icon? }
householdsRouter.get('/:householdId/stations', requireMembership, async (req, res) => {
  res.json({ stations: await listStations(req.membership.householdId) });
});

// Creating a station is OWNER only (members use stations, the owner sets them up).
householdsRouter.post('/:householdId/stations', requireMembership, requireRole('OWNER'), async (req, res) => {
  res.status(201).json({ station: await createStation(req.membership.householdId, req.body) });
});

// History: last 20 changes in the household.
householdsRouter.get('/:householdId/events', requireMembership, async (req, res) => {
  res.json({ events: await listHouseholdEvents(req.membership.householdId) });
});
