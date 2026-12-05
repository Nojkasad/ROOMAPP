// Stage 3 SaaS checks through the real API: roles and per-household (client) configuration.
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

// An OWNER with a household and one station, plus a MEMBER who joined with the invite code.
async function newHousehold(prefix) {
  const owner = await newUser(`${prefix}o`);
  const { body: h } = await owner.post('/api/households').send({ name: `${prefix} namai` }).expect(201);
  const { body: s } = await owner
    .post(`/api/households/${h.household.id}/stations`)
    .send({ name: 'Skalbimo mašina', states: ['Įkrauta', 'Skalbia', 'Iškrauta'] })
    .expect(201);
  const member = await newUser(`${prefix}m`);
  await member.post('/api/households/join').send({ inviteCode: h.household.inviteCode }).expect(200);
  return { owner, member, id: h.household.id, slug: s.station.slug };
}

// The member advances the station; then the action is moved 90 s into the past,
// as if the member pressed "Undo" a minute and a half later.
async function advanceThenWait90s(hh) {
  const { body: before } = await hh.member.get(`/api/stations/${hh.slug}`).expect(200);
  const { body } = await hh.member.post(`/api/stations/${hh.slug}/advance`).send({ version: before.station.version }).expect(200);
  const event = body.station.history[0];
  await prisma.event.update({ where: { id: event.id }, data: { createdAt: new Date(Date.now() - 90_000) } });
  return { eventId: event.id, version: body.station.version };
}

let a;
let b;
before(async () => {
  a = await newHousehold('a');
  b = await newHousehold('b');
});
after(() => prisma.$disconnect());

test('roles: a MEMBER cannot change household settings (403), the OWNER can (200)', async () => {
  const denied = await a.member.patch(`/api/households/${a.id}/settings`).send({ undoWindowSeconds: 120 }).expect(403);
  assert.match(denied.body.error, /OWNER/);
  assert.equal((await prisma.household.findUnique({ where: { id: a.id } })).undoWindowSeconds, 60); // unchanged

  const { body } = await a.owner.patch(`/api/households/${a.id}/settings`).send({ undoWindowSeconds: 120 }).expect(200);
  assert.equal(body.settings.undoWindowSeconds, 120);
});

test('settings: invalid values are rejected with 400 and a field name', async () => {
  const { body } = await b.owner.patch(`/api/households/${b.id}/settings`).send({ undoWindowSeconds: 5 }).expect(400);
  assert.equal(body.field, 'undoWindowSeconds');
});

test('client configuration: the same undo after 90 s works in A (120 s) and is rejected in B (60 s)', async () => {
  // Precondition from the previous test: A was set to 120 s; B was never changed (default 60 s).
  assert.equal((await prisma.household.findUnique({ where: { id: a.id } })).undoWindowSeconds, 120);
  assert.equal((await prisma.household.findUnique({ where: { id: b.id } })).undoWindowSeconds, 60);

  const inA = await advanceThenWait90s(a);
  const okA = await a.member.post(`/api/stations/${a.slug}/undo`).send(inA).expect(200);
  assert.equal(okA.body.station.currentState.name, 'Įkrauta'); // back where it was
  assert.equal(okA.body.station.history.length, 0); // the undone action no longer shows

  const inB = await advanceThenWait90s(b);
  const noB = await b.member.post(`/api/stations/${b.slug}/undo`).send(inB).expect(409);
  assert.match(noB.body.error, /per 60 s/);
  const stationB = await prisma.station.findUnique({ where: { publicSlug: b.slug }, include: { currentState: true } });
  assert.equal(stationB.currentState.name, 'Skalbia'); // B unchanged by the rejected undo
});

test('isolation: A\'s owner cannot change B\'s settings or undo B\'s actions (404)', async () => {
  await a.owner.patch(`/api/households/${b.id}/settings`).send({ undoWindowSeconds: 300 }).expect(404);
  await a.owner.post(`/api/stations/${b.slug}/undo`).send({ eventId: 1, version: 0 }).expect(404);
  assert.equal((await prisma.household.findUnique({ where: { id: b.id } })).undoWindowSeconds, 60);
});
