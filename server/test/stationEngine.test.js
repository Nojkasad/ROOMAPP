// Unit tests of the core module (Station State Engine). No database needed.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { planAdvance, validateCycle } from '../src/domain/stationEngine.js';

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
