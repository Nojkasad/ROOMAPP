// Unit tests of the core module (Station State Engine). No database needed.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { planAdvance, validateCycle, planUndo, validateUndoWindow, planCycleEdit } from '../src/domain/stationEngine.js';

// A washing machine cycle: Įkrauta -> Skalbia -> Iškrauta -> (back to) Įkrauta.
function washingMachine(currentName, version) {
  const loaded = { id: 1, name: 'Įkrauta' };
  const running = { id: 2, name: 'Skalbia' };
  const unloaded = { id: 3, name: 'Iškrauta' };
  loaded.nextState = running;
  running.nextState = unloaded;
  unloaded.nextState = loaded;
  const current = [loaded, running, unloaded].find((s) => s.name === currentName);
  return { version, currentState: current };
}

test('normal case: advances to the next state and raises the version by 1', () => {
  const plan = planAdvance(washingMachine('Įkrauta', 7), 7);
  assert.equal(plan.from.name, 'Įkrauta');
  assert.equal(plan.to.name, 'Skalbia');
  assert.equal(plan.nextVersion, 8);
});

test('edge case: the last state wraps around to the first one', () => {
  const plan = planAdvance(washingMachine('Iškrauta', 12), 12);
  assert.equal(plan.to.name, 'Įkrauta');
  assert.equal(plan.nextVersion, 13);
});

test('conflict: a version someone already changed is rejected with 409', () => {
  // Ona and Jonas both saw version 8; Ona was first, so the station is now at version 9.
  assert.throws(() => planAdvance(washingMachine('Skalbia', 9), 8), { status: 409 });
});

test('error: a request without a valid version is rejected with 400', () => {
  for (const bad of [undefined, null, '8', 8.5]) {
    assert.throws(() => planAdvance(washingMachine('Skalbia', 8), bad), { status: 400 }, `version ${bad}`);
  }
});

test('cycle validation: 2–10 states, names trimmed, blanks dropped', () => {
  assert.deepEqual(validateCycle([' Nešvarūs ', '', 'Švarūs']), ['Nešvarūs', 'Švarūs']);
  assert.throws(() => validateCycle(['Tik viena']), { status: 400 });
  assert.throws(() => validateCycle(Array.from({ length: 11 }, (_, i) => `B${i}`)), { status: 400 });
  assert.throws(() => validateCycle(['A', 'x'.repeat(31)]), { status: 400 });
  assert.throws(() => validateCycle('ne masyvas'), { status: 400 });
});

// ---- Undo (rule 6) ----

const ONA = 1;
const JONAS = 2;
const at = (hh, mm, ss) => new Date(Date.UTC(2026, 11, 6, hh, mm, ss));

// Jonas at 12:00:00 pressed by mistake: Iškrauta -> Įkrauta (that made it version 10).
function mistake() {
  return {
    station: { version: 10 },
    event: { id: 7, userId: JONAS, fromState: { id: 3, name: 'Iškrauta' }, createdAt: at(12, 0, 0), undone: false },
    lastEventId: 7,
    seenVersion: 10,
    windowSeconds: 60,
  };
}

test('undo: within the window the station goes back to the previous state', () => {
  const plan = planUndo({ ...mistake(), actor: { userId: JONAS, role: 'MEMBER' }, now: at(12, 0, 40) });
  assert.equal(plan.to.name, 'Iškrauta');
  assert.equal(plan.nextVersion, 11);
});

test('undo: boundary — exactly 60 s is allowed, 61 s is rejected (409)', () => {
  const jonas = { userId: JONAS, role: 'MEMBER' };
  assert.doesNotThrow(() => planUndo({ ...mistake(), actor: jonas, now: at(12, 1, 0) }));
  assert.throws(() => planUndo({ ...mistake(), actor: jonas, now: at(12, 1, 1) }), { status: 409, message: /per 60 s/ });
});

test('undo: the stage 1 scenario — at 12:01:05 it is too late', () => {
  assert.throws(
    () => planUndo({ ...mistake(), actor: { userId: JONAS, role: 'MEMBER' }, now: at(12, 1, 5) }),
    { status: 409 },
  );
});

test('undo: the window comes from the household setting (120 s allows 90 s)', () => {
  const plan = planUndo({ ...mistake(), windowSeconds: 120, actor: { userId: JONAS, role: 'MEMBER' }, now: at(12, 1, 30) });
  assert.equal(plan.to.name, 'Iškrauta');
});

test('undo: another member may not undo it (403), the owner may', () => {
  assert.throws(() => planUndo({ ...mistake(), actor: { userId: 99, role: 'MEMBER' }, now: at(12, 0, 10) }), { status: 403 });
  assert.doesNotThrow(() => planUndo({ ...mistake(), actor: { userId: ONA, role: 'OWNER' }, now: at(12, 0, 10) }));
});

test('undo: only the last action, not an older or already undone one (409)', () => {
  const jonas = { userId: JONAS, role: 'MEMBER' };
  assert.throws(() => planUndo({ ...mistake(), lastEventId: 8, actor: jonas, now: at(12, 0, 10) }), { status: 409 });
  const undone = { ...mistake(), actor: jonas, now: at(12, 0, 10) };
  undone.event = { ...undone.event, undone: true };
  assert.throws(() => planUndo(undone), { status: 409 });
});

test('undo: a stale version is a conflict (409), like advancing', () => {
  assert.throws(
    () => planUndo({ ...mistake(), seenVersion: 9, actor: { userId: JONAS, role: 'MEMBER' }, now: at(12, 0, 10) }),
    { status: 409 },
  );
});

test('settings: undo window must be a whole number from 10 to 300', () => {
  assert.equal(validateUndoWindow(120), 120);
  for (const bad of [9, 301, 60.5, '60', null]) assert.throws(() => validateUndoWindow(bad), { status: 400 });
});

// Editing the cycle. The washing machine's active states, currently at "Skalbia" (id 2), version 4.
const editable = () => ({
  version: 4,
  currentStateId: 2,
  states: [{ id: 1, name: 'Įkrauta' }, { id: 2, name: 'Skalbia' }, { id: 3, name: 'Iškrauta' }],
});

test('cycle edit: rename, add and remove in one go; the order follows the list', () => {
  const plan = planCycleEdit(editable(), [
    { id: 2, name: ' Skalbia 40° ' },
    { name: 'Džiūsta' },
    { id: 1, name: 'Įkrauta' },
  ], 4);
  assert.deepEqual(plan.keep, [{ id: 2, name: 'Skalbia 40°', order: 1 }, { id: 1, name: 'Įkrauta', order: 3 }]);
  assert.deepEqual(plan.create, [{ name: 'Džiūsta', order: 2 }]);
  assert.deepEqual(plan.archive, [3]); // left out -> archived, its history stays
  assert.equal(plan.nextVersion, 5);
});

test('cycle edit: the current state cannot be removed (400)', () => {
  assert.throws(
    () => planCycleEdit(editable(), [{ id: 1, name: 'Įkrauta' }, { id: 3, name: 'Iškrauta' }], 4),
    { status: 400, message: /Skalbia/ },
  );
});

test('cycle edit: same limits as a new cycle — 2 to 10 states, no empty names', () => {
  assert.throws(() => planCycleEdit(editable(), [{ id: 2, name: 'Skalbia' }], 4), { status: 400 });
  const eleven = [{ id: 2, name: 'Skalbia' }, ...Array.from({ length: 10 }, (_, i) => ({ name: `B${i}` }))];
  assert.throws(() => planCycleEdit(editable(), eleven, 4), { status: 400 });
  assert.throws(() => planCycleEdit(editable(), [{ id: 2, name: 'Skalbia' }, { id: 1, name: '  ' }], 4), { status: 400 });
});

test('cycle edit: unknown or repeated state ids are rejected (400)', () => {
  assert.throws(() => planCycleEdit(editable(), [{ id: 2, name: 'Skalbia' }, { id: 99, name: 'Svetima' }], 4), { status: 400 });
  assert.throws(() => planCycleEdit(editable(), [{ id: 2, name: 'Skalbia' }, { id: 2, name: 'Vėl' }], 4), { status: 400 });
});

test('cycle edit: a stale version is a conflict (409), like advancing', () => {
  assert.throws(() => planCycleEdit(editable(), [{ id: 2, name: 'Skalbia' }, { name: 'Nauja' }], 3), { status: 409 });
  assert.throws(() => planCycleEdit(editable(), [{ id: 2, name: 'Skalbia' }, { name: 'Nauja' }], undefined), { status: 400 });
});
