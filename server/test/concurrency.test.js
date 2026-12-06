// Quality attribute: reliability (data integrity) when many people change the same station at once.
// Stage 1 design doc, section 4: 50 simultaneous requests from 5 users, all with the same seen
// version, repeated 20 times. Every round: exactly 1 succeeds, 49 get a conflict (409),
// events grow by exactly 1, the version grows by exactly 1. Not a single deviation in 20 rounds.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { prisma } from '../src/db.js';

const USERS = 5;
const REQUESTS = 50;
const ROUNDS = 20;

// One real HTTP server for all requests, so they really run in parallel through the network stack.
let server;
let users = [];
let slug;
let stationId;

before(async () => {
  server = createApp().listen(0);

  const register = async (i) => {
    const agent = request.agent(server);
    const username = `c${i}_${crypto.randomBytes(4).toString('hex')}`;
    await agent.post('/api/auth/register').send({ username, password: 'testas123' }).expect(201);
    return agent;
  };
  const owner = await register(0);
  const { body: h } = await owner.post('/api/households').send({ name: 'Lenktynių namai' }).expect(201);
  const { body: s } = await owner
    .post(`/api/households/${h.household.id}/stations`)
    .send({ name: 'Skalbimo mašina', states: ['Įkrauta', 'Skalbia', 'Iškrauta'] })
    .expect(201);
  slug = s.station.slug;
  stationId = s.station.id;

  users = [owner];
  for (let i = 1; i < USERS; i++) {
    const member = await register(i);
    await member.post('/api/households/join').send({ inviteCode: h.household.inviteCode }).expect(200);
    users.push(member);
  }
});

after(async () => {
  server.close();
  await prisma.$disconnect();
});

test(`reliability: ${REQUESTS} simultaneous presses × ${ROUNDS} rounds → exactly one wins each time`, async () => {
  const results = [];

  for (let round = 1; round <= ROUNDS; round++) {
    const before = await prisma.station.findUnique({ where: { id: stationId } });
    const eventsBefore = await prisma.event.count({ where: { stationId } });

    // Everyone saw the same version and presses at the same moment (10 requests per user).
    const responses = await Promise.all(
      Array.from({ length: REQUESTS }, (_, i) =>
        users[i % USERS].post(`/api/stations/${slug}/advance`).send({ version: before.version }),
      ),
    );

    const ok = responses.filter((r) => r.status === 200).length;
    const conflicts = responses.filter((r) => r.status === 409).length;
    const after = await prisma.station.findUnique({ where: { id: stationId } });
    const eventsAfter = await prisma.event.count({ where: { stationId } });

    results.push({ round, ok, conflicts, versionDelta: after.version - before.version, eventDelta: eventsAfter - eventsBefore });
  }

  // Printed so the numbers can be copied into the architecture document.
  console.table(results);

  for (const r of results) {
    assert.equal(r.ok, 1, `round ${r.round}: successes`);
    assert.equal(r.conflicts, REQUESTS - 1, `round ${r.round}: conflicts`);
    assert.equal(r.versionDelta, 1, `round ${r.round}: version`);
    assert.equal(r.eventDelta, 1, `round ${r.round}: events`);
  }
});
