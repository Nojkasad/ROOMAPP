// Leaving a household through the real API: member, owner (ownership passes on), last member
// (household deleted), outsider (404) and two people leaving at the same moment.
import { test } from 'node:test';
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
  const { body } = await agent.get('/api/auth/me').expect(200);
  return { agent, id: body.user.id };
}

// An OWNER with a household and one station, plus members who join one after another
// (so the first in the list joined earliest).
async function newHousehold(memberCount) {
  const owner = await newUser('lo');
  const { body: h } = await owner.agent.post('/api/households').send({ name: 'Palikimo namai' }).expect(201);
  const id = h.household.id;
  const { body: s } = await owner.agent
    .post(`/api/households/${id}/stations`)
    .send({ name: 'Indaplovė', states: ['Nešvarūs', 'Švarūs'] })
    .expect(201);
  const members = [];
  for (let i = 0; i < memberCount; i++) {
    const m = await newUser(`lm${i}`);
    await m.agent.post('/api/households/join').send({ inviteCode: h.household.inviteCode }).expect(200);
    members.push(m);
  }
  return { id, owner, members, slug: s.station.slug, stationId: s.station.id };
}

const roleOf = async (userId, householdId) =>
  (await prisma.membership.findUnique({ where: { userId_householdId: { userId, householdId } } }))?.role ?? null;

test('member leaves: loses access (404), the household stays, their history stays', async () => {
  const hh = await newHousehold(1);
  const [member] = hh.members;
  const { body: st } = await member.agent.get(`/api/stations/${hh.slug}`).expect(200);
  await member.agent.post(`/api/stations/${hh.slug}/advance`).send({ version: st.station.version }).expect(200);

  const { body } = await member.agent.post(`/api/households/${hh.id}/leave`).expect(200);
  assert.deepEqual(body, { householdDeleted: false, newOwnerId: null });

  await member.agent.get(`/api/households/${hh.id}`).expect(404);
  await member.agent.get(`/api/stations/${hh.slug}`).expect(404);
  const { body: list } = await member.agent.get('/api/households').expect(200);
  assert.equal(list.households.some((h) => h.id === hh.id), false);

  assert.equal(await roleOf(hh.owner.id, hh.id), 'OWNER');
  assert.equal(await prisma.event.count({ where: { stationId: hh.stationId, userId: member.id } }), 1);
});

test('owner leaves: ownership passes to the member who joined earliest', async () => {
  const hh = await newHousehold(2);
  const [first, second] = hh.members;

  const { body } = await hh.owner.agent.post(`/api/households/${hh.id}/leave`).expect(200);
  assert.deepEqual(body, { householdDeleted: false, newOwnerId: first.id });

  assert.equal(await roleOf(hh.owner.id, hh.id), null);
  assert.equal(await roleOf(first.id, hh.id), 'OWNER');
  assert.equal(await roleOf(second.id, hh.id), 'MEMBER');
  // The new owner can now do owner-only things.
  await first.agent.patch(`/api/households/${hh.id}/settings`).send({ undoWindowSeconds: 90 }).expect(200);
});

test('last member leaves: the household, its stations and history are deleted', async () => {
  const hh = await newHousehold(0);

  const { body } = await hh.owner.agent.post(`/api/households/${hh.id}/leave`).expect(200);
  assert.deepEqual(body, { householdDeleted: true, newOwnerId: null });

  assert.equal(await prisma.household.findUnique({ where: { id: hh.id } }), null);
  assert.equal(await prisma.station.count({ where: { householdId: hh.id } }), 0);
  assert.equal(await prisma.event.count({ where: { stationId: hh.stationId } }), 0);
});

test('isolation: someone outside the household cannot "leave" it (404), nothing changes', async () => {
  const hh = await newHousehold(1);
  const outsider = await newUser('lx');

  await outsider.agent.post(`/api/households/${hh.id}/leave`).expect(404);
  assert.equal(await prisma.membership.count({ where: { householdId: hh.id } }), 2);
});

test('the last two members leave at the same moment: the household is deleted, not left empty', async () => {
  const hh = await newHousehold(1);
  const [member] = hh.members;

  const responses = await Promise.all([
    hh.owner.agent.post(`/api/households/${hh.id}/leave`),
    member.agent.post(`/api/households/${hh.id}/leave`),
  ]);

  assert.deepEqual(responses.map((r) => r.status), [200, 200]);
  assert.equal(responses.filter((r) => r.body.householdDeleted).length, 1);
  assert.equal(await prisma.household.findUnique({ where: { id: hh.id } }), null);
});
