// Integration tests through the real API (Express app + test database).
// The main one: one household (client) can't read or change another household's data.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { prisma } from '../src/db.js';

const app = createApp();

// A logged-in user: supertest's agent keeps the session cookie between requests.
async function newUser(prefix) {
  const agent = request.agent(app);
  const username = `${prefix}_${crypto.randomBytes(4).toString('hex')}`;
  await agent.post('/api/auth/register').send({ username, password: 'testas123' }).expect(201);
  return agent;
}

// A user with their own household and one station in it.
async function newTenant(prefix) {
  const agent = await newUser(prefix);
  const { body: h } = await agent.post('/api/households').send({ name: `${prefix} namai` }).expect(201);
  const { body: s } = await agent
    .post(`/api/households/${h.household.id}/stations`)
    .send({ name: 'Skalbimo mašina', states: ['Įkrauta', 'Skalbia', 'Iškrauta'] })
    .expect(201);
  return { agent, householdId: h.household.id, station: s.station };
}

let a;
let b;
before(async () => {
  a = await newTenant('a');
  b = await newTenant('b');
});
after(() => prisma.$disconnect());

test('isolation: a member of household A can neither read nor change household B', async () => {
  // Reading: B's household, its stations, its history and its station page all answer 404 for A,
  // the same as for something that doesn't exist (A can't even tell that B exists).
  await a.agent.get(`/api/households/${b.householdId}`).expect(404);
  await a.agent.get(`/api/households/${b.householdId}/stations`).expect(404);
  await a.agent.get(`/api/households/${b.householdId}/events`).expect(404);
  await a.agent.get(`/api/stations/${b.station.slug}`).expect(404);

  // Changing: advancing B's station, or adding a station to B, is refused too.
  await a.agent.post(`/api/stations/${b.station.slug}/advance`).send({ version: b.station.version }).expect(404);
  await a.agent.post(`/api/households/${b.householdId}/stations`).send({ name: 'X', states: ['1', '2'] }).expect(404);

  // And in the database B is untouched: same state, same version, no events, still one station.
  const stored = await prisma.station.findUnique({ where: { publicSlug: b.station.slug } });
  assert.equal(stored.currentStateId, b.station.currentState.id);
  assert.equal(stored.version, b.station.version);
  assert.equal(await prisma.event.count({ where: { stationId: stored.id } }), 0);
  assert.equal(await prisma.station.count({ where: { householdId: b.householdId } }), 1);

  // A's list of households contains only A's own.
  const { body } = await a.agent.get('/api/households').expect(200);
  assert.deepEqual(body.households.map((h) => h.id), [a.householdId]);
});

test('end to end: advancing saves the change; a second press with the old version gets 409', async () => {
  const seen = a.station.version;
  const first = await a.agent.post(`/api/stations/${a.station.slug}/advance`).send({ version: seen }).expect(200);
  assert.equal(first.body.station.currentState.name, 'Skalbia');
  assert.equal(first.body.station.version, seen + 1);
  assert.equal(first.body.station.history.length, 1);

  // Someone else's phone still shows the old version.
  const second = await a.agent.post(`/api/stations/${a.station.slug}/advance`).send({ version: seen }).expect(409);
  assert.match(second.body.error, /pakeista/);

  const stored = await prisma.station.findUnique({ where: { publicSlug: a.station.slug } });
  assert.equal(stored.version, seen + 1); // the station moved exactly one step, not two
});

test('not logged in: the API answers 401 and changes nothing', async () => {
  await request(app).post(`/api/stations/${a.station.slug}/advance`).send({ version: 0 }).expect(401);
});
