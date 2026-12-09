// Editing and deleting a station through the real API: the cycle is rebuilt correctly,
// history survives removed states, roles and isolation hold, and edits respect the version lock.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { prisma } from '../src/db.js';

const app = createApp();

async function newUser(prefix) {
  const agent = request.agent(app);
  const username = `${prefix}_${crypto.randomBytes(4).toString('hex')}`;
  await agent.post('/api/auth/register').send({ username, password: 'testas123' }).expect(201);
  return agent;
}

// An OWNER and a MEMBER in one household.
async function newHousehold(prefix) {
  const owner = await newUser(`${prefix}o`);
  const { body: h } = await owner.post('/api/households').send({ name: `${prefix} namai` }).expect(201);
  const member = await newUser(`${prefix}m`);
  await member.post('/api/households/join').send({ inviteCode: h.household.inviteCode }).expect(200);
  return { owner, member, id: h.household.id };
}

// A fresh washing machine station: Įkrauta -> Skalbia -> Iškrauta, at Įkrauta.
async function newStation(hh) {
  const { body } = await hh.owner
    .post(`/api/households/${hh.id}/stations`)
    .send({ name: 'Skalbimo mašina', states: ['Įkrauta', 'Skalbia', 'Iškrauta'] })
    .expect(201);
  return body.station;
}

const byName = (station, name) => station.states.find((s) => s.name === name);

let a;
let b;
before(async () => {
  a = await newHousehold('ea');
  b = await newHousehold('eb');
});
after(() => prisma.$disconnect());

test('edit: the owner renames, adds and removes states; the new cycle works and history keeps the old name', async () => {
  const st = await newStation(a);
  // Two presses so the history has Įkrauta -> Skalbia -> Iškrauta; the station is now at Iškrauta.
  let { body } = await a.member.post(`/api/stations/${st.slug}/advance`).send({ version: st.version }).expect(200);
  ({ body } = await a.member.post(`/api/stations/${st.slug}/advance`).send({ version: body.station.version }).expect(200));
  const before = body.station;

  // New cycle: Iškrauta -> Įkrauta -> Džiūsta. "Skalbia" is removed, "Įkrauta" renamed.
  const { body: edited } = await a.owner
    .patch(`/api/stations/${st.slug}`)
    .send({
      version: before.version,
      name: 'Skalbyklė',
      icon: '🧺',
      states: [
        { id: byName(before, 'Iškrauta').id, name: 'Iškrauta' },
        { id: byName(before, 'Įkrauta').id, name: 'Įkrauta (pilna)' },
        { name: 'Džiūsta' },
      ],
    })
    .expect(200);
  const s = edited.station;
  assert.equal(s.name, 'Skalbyklė');
  assert.equal(s.icon, '🧺');
  assert.equal(s.version, before.version + 1);
  assert.deepEqual(s.states.map((x) => x.name), ['Iškrauta', 'Įkrauta (pilna)', 'Džiūsta']);
  assert.equal(s.currentState.name, 'Iškrauta');
  assert.equal(s.nextState.name, 'Įkrauta (pilna)');

  // History still shows the removed state by name, and the state row is archived, not deleted.
  assert.deepEqual(s.history.map((e) => `${e.from}->${e.to}`), ['Skalbia->Iškrauta', 'Įkrauta (pilna)->Skalbia']);
  const removed = await prisma.state.findUnique({ where: { id: byName(before, 'Skalbia').id } });
  assert.equal(removed.archived, true);
  assert.equal(removed.nextStateId, null);

  // A full lap through the new cycle comes back to the start.
  let version = s.version;
  const visited = [];
  for (let i = 0; i < 3; i++) {
    const { body: r } = await a.member.post(`/api/stations/${st.slug}/advance`).send({ version }).expect(200);
    visited.push(r.station.currentState.name);
    version = r.station.version;
  }
  assert.deepEqual(visited, ['Įkrauta (pilna)', 'Džiūsta', 'Iškrauta']);

  // A page that still shows the cycle before the edit gets a conflict.
  await a.member.post(`/api/stations/${st.slug}/advance`).send({ version: before.version }).expect(409);
});

test('roles: a MEMBER can neither create nor edit a station (403), and nothing changes', async () => {
  const st = await newStation(a);
  const stationsBefore = await prisma.station.count({ where: { householdId: a.id } });

  await a.member
    .post(`/api/households/${a.id}/stations`)
    .send({ name: 'Nario stotelė', states: ['Viena', 'Dvi'] })
    .expect(403);
  await a.member
    .patch(`/api/stations/${st.slug}`)
    .send({ version: st.version, name: 'Pervadinta', states: st.states.map(({ id, name }) => ({ id, name })) })
    .expect(403);

  assert.equal(await prisma.station.count({ where: { householdId: a.id } }), stationsBefore);
  const stored = await prisma.station.findUnique({ where: { id: st.id } });
  assert.equal(stored.name, 'Skalbimo mašina');
  assert.equal(stored.version, st.version);
  // Using the station stays open to every member.
  await a.member.post(`/api/stations/${st.slug}/advance`).send({ version: st.version }).expect(200);
});

test('edit: the current state cannot be removed, and nothing changes (400)', async () => {
  const st = await newStation(a);
  const { body } = await a.owner
    .patch(`/api/stations/${st.slug}`)
    .send({ version: st.version, name: st.name, states: [{ id: byName(st, 'Skalbia').id, name: 'Skalbia' }, { name: 'Nauja' }] })
    .expect(400);
  assert.match(body.error, /Įkrauta/);
  const stored = await prisma.station.findUnique({ where: { id: st.id } });
  assert.equal(stored.version, st.version);
  assert.equal(await prisma.state.count({ where: { stationId: st.id, archived: false } }), 3);
});

test('an edit racing presses with the same version: exactly one request succeeds, every round', async () => {
  const st = await newStation(a);
  for (let round = 1; round <= 10; round++) {
    const { body } = await a.owner.get(`/api/stations/${st.slug}`).expect(200);
    const seen = body.station;
    // One edit among nine presses, sent at once; its place in the list moves every round,
    // so sometimes a press and sometimes the edit reaches the database first.
    const requests = Array.from({ length: 9 }, () =>
      a.member.post(`/api/stations/${st.slug}/advance`).send({ version: seen.version }),
    );
    const edit = a.owner.patch(`/api/stations/${st.slug}`).send({
      version: seen.version,
      name: st.name,
      states: seen.states.map(({ id }, i) => ({ id, name: `Būsena ${i + 1}.${round}` })),
    });
    requests.splice(round % 10, 0, edit);

    const statuses = (await Promise.all(requests)).map((r) => r.status);
    assert.equal(statuses.filter((s) => s === 200).length, 1, `round ${round}: successes ${statuses}`);
    assert.equal(statuses.filter((s) => s === 409).length, 9, `round ${round}: conflicts ${statuses}`);
    const stored = await prisma.station.findUnique({ where: { id: st.id } });
    assert.equal(stored.version, seen.version + 1, `round ${round}: version`);
  }
});

test('delete: a MEMBER is refused (403); the OWNER deletes the station with its history (204)', async () => {
  const st = await newStation(a);
  await a.member.post(`/api/stations/${st.slug}/advance`).send({ version: st.version }).expect(200);

  await a.member.delete(`/api/stations/${st.slug}`).expect(403);
  assert.ok(await prisma.station.findUnique({ where: { id: st.id } }));

  await a.owner.delete(`/api/stations/${st.slug}`).expect(204);
  assert.equal(await prisma.station.findUnique({ where: { id: st.id } }), null);
  assert.equal(await prisma.state.count({ where: { stationId: st.id } }), 0);
  assert.equal(await prisma.event.count({ where: { stationId: st.id } }), 0);
  await a.owner.get(`/api/stations/${st.slug}`).expect(404); // the printed QR now shows "not found"
});

test('isolation: A\'s owner can neither edit nor delete B\'s station (404), and B is untouched', async () => {
  const st = await newStation(b);
  await a.owner
    .patch(`/api/stations/${st.slug}`)
    .send({ version: st.version, name: 'Svetima', states: st.states.map(({ id, name }) => ({ id, name })) })
    .expect(404);
  await a.owner.delete(`/api/stations/${st.slug}`).expect(404);

  const stored = await prisma.station.findUnique({ where: { id: st.id } });
  assert.equal(stored.name, 'Skalbimo mašina');
  assert.equal(stored.version, st.version);
});
