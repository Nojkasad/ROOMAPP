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
