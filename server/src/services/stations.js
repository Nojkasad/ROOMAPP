import crypto from 'node:crypto';
import { prisma } from '../db.js';
import { HttpError } from '../lib/httpError.js';
import { stationUrl } from '../lib/qr.js';
import { publicUser } from './auth.js';
import { validateCycle, planAdvance, planUndo, planCycleEdit, CONFLICT_MESSAGE } from '../domain/stationEngine.js';

const isUniqueViolation = (err) => err?.code === 'P2002';

// Random, unguessable slug for the QR URL (/s/<slug>), e.g. "Xk3J9xQ2mPa".
// Unguessable so nobody can walk through /s/1, /s/2... Access is still checked by membership.
const generateSlug = () => crypto.randomBytes(8).toString('base64url');

// What the station's current state, next state and states look like in every response.
const STATION_INCLUDE = {
  currentState: { include: { nextState: true } },
  states: { where: { archived: false }, orderBy: { order: 'asc' } }, // the cycle; archived ones only in history
  household: { select: { undoWindowSeconds: true } }, // the household's own undo setting
};

function stationView(station) {
  return {
    id: station.id,
    name: station.name,
    icon: station.icon,
    slug: station.publicSlug,
    url: stationUrl(station.publicSlug),
    householdId: station.householdId,
    version: station.version, // the client sends this back when advancing (optimistic lock)
    undoWindowSeconds: station.household.undoWindowSeconds,
    currentState: { id: station.currentState.id, name: station.currentState.name },
    nextState: { id: station.currentState.nextState.id, name: station.currentState.nextState.name },
    states: station.states.map((s) => ({ id: s.id, name: s.name, order: s.order })),
  };
}

const EVENT_INCLUDE = { user: true, station: true, fromState: true, toState: true };

function eventView(e) {
  return {
    id: e.id,
    createdAt: e.createdAt,
    user: publicUser(e.user),
    station: { id: e.station.id, name: e.station.name, icon: e.station.icon, slug: e.station.publicSlug },
    from: e.fromState.name,
    to: e.toState.name,
  };
}

// Creates a station and its state cycle inside a transaction (tx). Also used by the seed.
// Order matters because Station and State point at each other:
//   1. station (no current state yet)
//   2. states (no next pointer yet)
//   3. link each state to the next one, last -> first closes the cycle
//   4. set the station's current state
export async function createStationWithCycle(tx, { householdId, name, icon, publicSlug, stateNames, currentIndex = 0 }) {
  const station = await tx.station.create({ data: { householdId, name, icon, publicSlug } });

  const states = [];
  for (const [i, stateName] of stateNames.entries()) {
    states.push(await tx.state.create({ data: { stationId: station.id, name: stateName, order: i + 1 } }));
  }

  await linkCycle(tx, states);

  await tx.station.update({ where: { id: station.id }, data: { currentStateId: states[currentIndex].id } });

  return { station, states };
}

// Points each state to the next one in the given order; the last one back to the first.
// The states' nextStateId must be null beforehand (nextStateId is unique).
async function linkCycle(tx, states) {
  for (const [i, state] of states.entries()) {
    const next = states[(i + 1) % states.length]; // % wraps the last one back to index 0
    await tx.state.update({ where: { id: state.id }, data: { nextStateId: next.id } });
  }
}

// Name and icon, shared by creating and editing a station.
function validateStationDetails(body) {
  const name = typeof body?.name === 'string' ? body.name.trim() : '';
  if (name.length < 1 || name.length > 50) throw new HttpError(400, 'Stotelės pavadinimas turi būti 1–50 simbolių', 'name');

  const icon = typeof body?.icon === 'string' && body.icon.trim() ? body.icon.trim().slice(0, 30) : null;
  return { name, icon };
}

function validateStationInput(body) {
  return { ...validateStationDetails(body), stateNames: validateCycle(body?.states) };
}

// Create a station in a household (OWNER only; membership and role checked by the route).
export async function createStation(householdId, body) {
  const { name, stateNames, icon } = validateStationInput(body);

  // A slug collision is practically impossible (2^64 options), but if it happens the unique rule
  // rejects it, the whole transaction rolls back and we try again with a new slug.
  for (let attempt = 0; attempt < 5; attempt++) {
    try {
      const id = await prisma.$transaction(async (tx) => {
        const { station } = await createStationWithCycle(tx, {
          householdId,
          name,
          icon,
          publicSlug: generateSlug(),
          stateNames,
        });
        return station.id;
      });
      return stationView(await prisma.station.findUnique({ where: { id }, include: STATION_INCLUDE }));
    } catch (err) {
      if (!isUniqueViolation(err)) throw err;
    }
  }
  throw new Error('Could not generate a unique station slug');
}

// Household page: every station with its last 3 changes, so the card can show them
// and be advanced right there. Still one findMany: Prisma fetches the events per station.
export async function listStations(householdId) {
  const stations = await prisma.station.findMany({
    where: { householdId },
    orderBy: { id: 'asc' },
    include: {
      ...STATION_INCLUDE,
      events: { where: { undone: false }, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], take: 3, include: EVENT_INCLUDE },
    },
  });
  return stations.map((st) => ({ ...stationView(st), history: st.events.map(eventView) }));
}

// Station by its QR slug, or null. The route checks membership afterwards.
export async function findStationBySlug(slug) {
  return prisma.station.findUnique({ where: { publicSlug: String(slug) }, include: STATION_INCLUDE });
}

// The scan page: the station + its last 5 changes.
export async function getStationPage(station) {
  const events = await prisma.event.findMany({
    where: { stationId: station.id, undone: false },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    take: 5,
    include: EVENT_INCLUDE,
  });
  return { ...stationView(station), history: events.map(eventView) };
}

// Move the station one step forward in its cycle and record who did it.
// The rules (next state, version check) are in domain/stationEngine.js; this function saves the result.
//
// The UPDATE repeats the version check in the database: if two people press "Next" at the
// same moment, both pass planAdvance, but only one UPDATE matches -> the other gets 409,
// instead of the station silently skipping a state.
// The UPDATE and the event are in one transaction: either both are saved or neither.
export async function advanceStation(userId, station, body) {
  const { from, to, nextVersion } = planAdvance(station, body?.version);

  await prisma.$transaction(async (tx) => {
    const updated = await tx.station.updateMany({
      where: { id: station.id, version: station.version },
      data: { currentStateId: to.id, version: nextVersion },
    });
    if (updated.count === 0) throw new HttpError(409, CONFLICT_MESSAGE);

    await tx.event.create({ data: { stationId: station.id, userId, fromStateId: from.id, toStateId: to.id } });
  });

  return getStationPage(await findStationBySlug(station.publicSlug));
}

// Undo the station's last action (rule 6). The rules are in planUndo; this loads what it needs
// and saves the result. Body: { eventId, version }.
// The same database-level version check as advancing, so an undo and an advance (or two undos)
// at the same moment can't both succeed. The undone event is kept, marked undone = true.
export async function undoStation(actor, station, body, now = new Date()) {
  const event = await prisma.event.findFirst({
    where: { id: Number(body?.eventId) || 0, stationId: station.id },
    include: { fromState: true },
  });
  if (!event) throw new HttpError(404, 'Veiksmas nerastas');

  const last = await prisma.event.findFirst({
    where: { stationId: station.id, undone: false },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    select: { id: true },
  });

  const { to, nextVersion } = planUndo({
    station,
    event,
    lastEventId: last?.id ?? null,
    actor,
    seenVersion: body?.version,
    now,
    windowSeconds: station.household.undoWindowSeconds,
  });

  await prisma.$transaction(async (tx) => {
    const updated = await tx.station.updateMany({
      where: { id: station.id, version: station.version },
      data: { currentStateId: to.id, version: nextVersion },
    });
    if (updated.count === 0) throw new HttpError(409, CONFLICT_MESSAGE);
    await tx.event.update({ where: { id: event.id }, data: { undone: true } });
  });

  return getStationPage(await findStationBySlug(station.publicSlug));
}

// Edit a station: name, icon and its cycle (OWNER only; checked by the route).
// Body: { version, name, icon, states: [{ id?, name }] }. The rules are in planCycleEdit.
// One transaction with the same version check as advancing: an edit and a press at the same
// moment can't both succeed, and pages still showing the old cycle get 409 and reload.
export async function updateStation(station, body) {
  const { name, icon } = validateStationDetails(body);
  const plan = planCycleEdit(station, body?.states, body?.version);

  await prisma.$transaction(async (tx) => {
    const updated = await tx.station.updateMany({
      where: { id: station.id, version: station.version },
      data: { name, icon, version: plan.nextVersion },
    });
    if (updated.count === 0) throw new HttpError(409, CONFLICT_MESSAGE);

    // nextStateId and (stationId, order) are unique, so the cycle is rebuilt in steps:
    // 1. unlink every state; 2. move archived and kept states to order = -id (free, unique);
    // 3. give kept and new states their final orders 1..n; 4. link them in that order.
    await tx.state.updateMany({ where: { stationId: station.id }, data: { nextStateId: null } });
    for (const id of plan.archive) {
      await tx.state.update({ where: { id }, data: { archived: true, order: -id } });
    }
    for (const { id } of plan.keep) {
      await tx.state.update({ where: { id }, data: { order: -id } });
    }
    for (const { id, name: stateName, order } of plan.keep) {
      await tx.state.update({ where: { id }, data: { name: stateName, order } });
    }
    for (const { name: stateName, order } of plan.create) {
      await tx.state.create({ data: { stationId: station.id, name: stateName, order } });
    }
    const cycle = await tx.state.findMany({ where: { stationId: station.id, archived: false }, orderBy: { order: 'asc' } });
    await linkCycle(tx, cycle);
  });

  return getStationPage(await findStationBySlug(station.publicSlug));
}

// Delete a station with its states and history (OWNER only; checked by the route).
// Its printed QR code then answers "not found".
export async function deleteStation(station) {
  await prisma.station.delete({ where: { id: station.id } });
}

// Household history: the last 20 changes across all its stations, in one query.
export async function listHouseholdEvents(householdId) {
  const events = await prisma.event.findMany({
    where: { station: { householdId }, undone: false },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    take: 20,
    include: EVENT_INCLUDE,
  });
  return events.map(eventView);
}
