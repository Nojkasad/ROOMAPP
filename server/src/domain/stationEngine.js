import { HttpError } from '../lib/httpError.js';

// Station State Engine: the core business rules, as plain functions.
// No database and no Express here, so the rules can be read and unit-tested on their own.
// services/stations.js loads data, calls these functions and saves the result.

export const MIN_STATES = 2;
export const MAX_STATES = 10;
export const MAX_STATE_NAME = 30;

export const CONFLICT_MESSAGE = 'Stotelė ką tik pakeista, atnaujink puslapį';

// Rule 1: a cycle has 2–10 states with non-empty names of at most 30 characters.
// Takes what the user typed, returns the cleaned names (trimmed, blanks dropped).
// The cycle is always closed (last -> first) when it is saved, so it can't contain dead ends.
export function validateCycle(input) {
  const names = Array.isArray(input)
    ? input.map((s) => (typeof s === 'string' ? s.trim() : '')).filter(Boolean)
    : [];
  if (names.length < MIN_STATES || names.length > MAX_STATES) {
    throw new HttpError(400, `Stotelė turi turėti nuo ${MIN_STATES} iki ${MAX_STATES} būsenų`);
  }
  if (names.some((s) => s.length > MAX_STATE_NAME)) {
    throw new HttpError(400, `Būsenos pavadinimas gali būti iki ${MAX_STATE_NAME} simbolių`);
  }
  return names;
}

// Rule 3: a transition always goes to the next state in the cycle, and only if the version
// the person saw is still the current one (optimistic lock). On success the version goes up by 1.
//
// station: { version, currentState: { id, name, nextState: { id, name } } }
// seenVersion: the version the client sent back.
// Returns the plan; the caller saves it (and repeats the version check in the UPDATE itself,
// which also catches two requests arriving at the same moment).
export function planAdvance(station, seenVersion) {
  if (!Number.isInteger(seenVersion)) throw new HttpError(400, 'Trūksta stotelės versijos');
  if (seenVersion !== station.version) throw new HttpError(409, CONFLICT_MESSAGE);

  const from = station.currentState;
  return { from, to: from.nextState, nextVersion: station.version + 1 };
}

// Editing a station's cycle. The client sends the new cycle in order: existing states by id
// (they may be renamed), new ones without an id. Existing states left out are archived, not
// deleted, so the history that points to them keeps working.
//   - names: the same rules as a new cycle (rule 1); an empty name is an error here, not dropped,
//     because silently dropping a renamed state would archive it by accident;
//   - ids must be this station's active states, each at most once;
//   - the current state can't be removed (the station would point outside its cycle);
//   - like advancing, it needs the version the person saw (optimistic lock).
//
// station: { version, currentStateId, states: [{ id, name }] }   active states only
// input:   [{ id?, name }]                                         the new cycle, in order
// Returns { keep: [{ id, name, order }], create: [{ name, order }], archive: [id], nextVersion }.
export function planCycleEdit(station, input, seenVersion) {
  if (!Number.isInteger(seenVersion)) throw new HttpError(400, 'Trūksta stotelės versijos');
  if (seenVersion !== station.version) throw new HttpError(409, CONFLICT_MESSAGE);

  if (!Array.isArray(input)) throw new HttpError(400, 'Trūksta būsenų sąrašo', 'states');
  const rows = input.map((row) => ({
    id: row?.id ?? null,
    name: typeof row?.name === 'string' ? row.name.trim() : '',
  }));
  if (rows.some((r) => r.name === '')) throw new HttpError(400, 'Būsenos pavadinimas negali būti tuščias', 'states');
  validateCycle(rows.map((r) => r.name)); // 2–10 states, names up to 30 characters

  const active = new Map(station.states.map((s) => [s.id, s]));
  const seen = new Set();
  for (const r of rows) {
    if (r.id === null) continue;
    if (!active.has(r.id) || seen.has(r.id)) throw new HttpError(400, 'Nežinoma būsena', 'states');
    seen.add(r.id);
  }
  if (!seen.has(station.currentStateId)) {
    const current = active.get(station.currentStateId);
    throw new HttpError(400, `Dabartinės būsenos „${current?.name ?? ''}“ pašalinti negalima`, 'states');
  }

  const keep = [];
  const create = [];
  rows.forEach((r, i) => (r.id === null ? create : keep).push({ ...r, order: i + 1 }));
  return {
    keep,
    create: create.map(({ name, order }) => ({ name, order })),
    archive: station.states.filter((s) => !seen.has(s.id)).map((s) => s.id),
    nextVersion: station.version + 1,
  };
}

// Client (tenant) configuration: each household chooses its own undo window.
export const DEFAULT_UNDO_WINDOW = 60;
export const MIN_UNDO_WINDOW = 10;
export const MAX_UNDO_WINDOW = 300;

export function validateUndoWindow(value) {
  if (!Number.isInteger(value) || value < MIN_UNDO_WINDOW || value > MAX_UNDO_WINDOW) {
    throw new HttpError(400, `Atšaukimo laikas turi būti nuo ${MIN_UNDO_WINDOW} iki ${MAX_UNDO_WINDOW} s`, 'undoWindowSeconds');
  }
  return value;
}

// Rule 6: undo is allowed only when
//   (a) the action is the station's last action that isn't already undone,
//   (b) at most windowSeconds have passed since it (the boundary itself still counts),
//   (c) the person undoing did the action, or is the household OWNER.
// Like advancing, it also needs the version the person saw (optimistic lock).
// Result: the station goes back to the action's starting state and the version goes up by 1.
//
// station:     { version }
// event:       { id, userId, fromState, createdAt, undone }   the action to undo
// lastEventId: id of the station's latest action that isn't undone (null if none)
// actor:       { userId, role }   who is undoing, and their role in the household
// now:         Date   passed in, so tests control the clock
export function planUndo({ station, event, lastEventId, actor, seenVersion, now, windowSeconds }) {
  if (!Number.isInteger(seenVersion)) throw new HttpError(400, 'Trūksta stotelės versijos');
  if (event.undone || event.id !== lastEventId) {
    throw new HttpError(409, 'Atšaukti galima tik paskutinį stotelės veiksmą');
  }
  if (event.userId !== actor.userId && actor.role !== 'OWNER') {
    throw new HttpError(403, 'Atšaukti gali tik veiksmą atlikęs žmogus arba savininkas');
  }
  const secondsPassed = (now.getTime() - event.createdAt.getTime()) / 1000;
  if (secondsPassed > windowSeconds) {
    throw new HttpError(409, `Atšaukti galima tik per ${windowSeconds} s`);
  }
  if (seenVersion !== station.version) throw new HttpError(409, CONFLICT_MESSAGE);

  return { to: event.fromState, nextVersion: station.version + 1 };
}
