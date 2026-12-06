// Demo data for development and the presentation.
// Run with: npm run db:seed   (safe to run again: it replaces only the demo data)
//
// Two separate households = two clients (tenants), each with its own users and stations.
// Nobody is a member of both, so the presentation can show that one can't see the other.
import bcrypt from 'bcrypt';
import { prisma } from '../src/db.js';
import { createStationWithCycle } from '../src/services/stations.js'; // same code the API uses

const DEMO_PASSWORD = 'demo1234';
const DEMO_USERS = [
  { username: 'tomas', displayName: 'Tomas' }, // household 1
  { username: 'ieva', displayName: 'Ieva' }, //   household 1
  { username: 'jonas', displayName: 'Jonas' }, // household 2
  { username: 'ona', displayName: 'Ona' }, //     household 2
];
const DEMO_INVITE_CODES = ['DEMO2026', 'DEMO2027'];

const minutesAgo = (m) => new Date(Date.now() - m * 60_000);

// Records a state change the same way the app will: an event + station moves on + version + 1.
async function advance(tx, { station, from, to, user, at }) {
  await tx.event.create({
    data: { stationId: station.id, userId: user.id, fromStateId: from.id, toStateId: to.id, createdAt: at },
  });
  await tx.station.update({
    where: { id: station.id },
    data: { currentStateId: to.id, version: { increment: 1 } },
  });
}

async function main() {
  // Hash once outside the transaction: bcrypt is deliberately slow.
  const passwordHash = await bcrypt.hash(DEMO_PASSWORD, 10);

  await prisma.$transaction(async (tx) => {
    // Remove previous demo data only. Cascades delete memberships, stations, states and events.
    await tx.household.deleteMany({ where: { inviteCode: { in: DEMO_INVITE_CODES } } });
    await tx.user.deleteMany({ where: { username: { in: DEMO_USERS.map((u) => u.username) } } });

    const [tomas, ieva, jonas, ona] = await Promise.all(
      DEMO_USERS.map((u) => tx.user.create({ data: { ...u, passwordHash } })),
    );

    const household = await tx.household.create({
      data: {
        name: 'Demo namai',
        inviteCode: DEMO_INVITE_CODES[0],
        memberships: {
          create: [
            { userId: tomas.id, role: 'OWNER' },
            { userId: ieva.id, role: 'MEMBER' },
          ],
        },
      },
    });

    // Washing machine: Įkrauta -> Skalbia -> Iškrauta -> back to Įkrauta
    const washer = await createStationWithCycle(tx, {
      householdId: household.id,
      name: 'Skalbimo mašina',
      icon: '🧺',
      publicSlug: 'demo-skalbykle',
      stateNames: ['Įkrauta', 'Skalbia', 'Iškrauta'],
    });
    const [loaded, running, unloaded] = washer.states;
    await advance(tx, { station: washer.station, from: loaded, to: running, user: tomas, at: minutesAgo(150) });
    await advance(tx, { station: washer.station, from: running, to: unloaded, user: ieva, at: minutesAgo(60) });

    // Dishwasher: Nešvarūs -> Plauna -> Švarūs -> Iškrauti -> back to Nešvarūs
    const dishwasher = await createStationWithCycle(tx, {
      householdId: household.id,
      name: 'Indaplovė',
      icon: '🍽️',
      publicSlug: 'demo-indaplove',
      stateNames: ['Nešvarūs', 'Plauna', 'Švarūs', 'Iškrauti'],
    });
    const [dirty, washing] = dishwasher.states;
    await advance(tx, { station: dishwasher.station, from: dirty, to: washing, user: ieva, at: minutesAgo(20) });

    // Household 2: a different client with its own members and stations.
    const dorm = await tx.household.create({
      data: {
        name: 'Bendrabutis 204',
        inviteCode: DEMO_INVITE_CODES[1],
        memberships: {
          create: [
            { userId: jonas.id, role: 'OWNER' },
            { userId: ona.id, role: 'MEMBER' },
          ],
        },
      },
    });

    // Bin: Pilna -> Išnešta -> back to Pilna
    const bin = await createStationWithCycle(tx, {
      householdId: dorm.id,
      name: 'Šiukšlės',
      icon: '🗑️',
      publicSlug: 'demo-siuksles',
      stateNames: ['Pilna', 'Išnešta'],
    });
    const [full, emptied] = bin.states;
    await advance(tx, { station: bin.station, from: full, to: emptied, user: ona, at: minutesAgo(90) });

    // Cat: Nepašertas -> Pašertas -> back to Nepašertas
    const cat = await createStationWithCycle(tx, {
      householdId: dorm.id,
      name: 'Katinas',
      icon: '🐈',
      publicSlug: 'demo-katinas',
      stateNames: ['Nepašertas', 'Pašertas'],
    });
    const [hungry, fed] = cat.states;
    await advance(tx, { station: cat.station, from: hungry, to: fed, user: jonas, at: minutesAgo(30) });
  });

  console.log('Seed done.');
  console.log(`  Password for all demo users: ${DEMO_PASSWORD}`);
  console.log(`  "Demo namai" (${DEMO_INVITE_CODES[0]}): tomas, ieva  -> /s/demo-skalbykle, /s/demo-indaplove`);
  console.log(`  "Bendrabutis 204" (${DEMO_INVITE_CODES[1]}): jonas, ona -> /s/demo-siuksles, /s/demo-katinas`);
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
