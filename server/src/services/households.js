import { prisma } from '../db.js';
import { HttpError } from '../lib/httpError.js';
import { generateInviteCode, normalizeInviteCode } from '../lib/inviteCode.js';
import { publicUser } from './auth.js';
import { validateUndoWindow } from '../domain/stationEngine.js';

const isUniqueViolation = (err) => err?.code === 'P2002';

function validateName(body) {
  const name = typeof body?.name === 'string' ? body.name.trim() : '';
  if (name.length < 1 || name.length > 50) throw new HttpError(400, 'Namų ūkio pavadinimas turi būti 1–50 simbolių');
  return name;
}

// Runs fn(code) with a fresh invite code. In the extremely rare case the code already exists,
// the unique rule in the database rejects it and we simply try another one.
async function withUniqueInviteCode(fn) {
  for (let attempt = 0; attempt < 5; attempt++) {
    try {
      return await fn(generateInviteCode());
    } catch (err) {
      if (!isUniqueViolation(err)) throw err;
    }
  }
  throw new Error('Could not generate a unique invite code');
}

// Create a household; the creator becomes its OWNER.
// The nested create saves the household and the membership in one statement, so a household
// can never exist without an owner.
export async function createHousehold(userId, body) {
  const name = validateName(body);
  const household = await withUniqueInviteCode((inviteCode) =>
    prisma.household.create({
      data: { name, inviteCode, memberships: { create: { userId, role: 'OWNER' } } },
    }),
  );
  return { id: household.id, name: household.name, inviteCode: household.inviteCode, role: 'OWNER', memberCount: 1 };
}

// Only the caller's households: the query starts from Membership, so it can't return anyone else's.
export async function listHouseholds(userId) {
  const memberships = await prisma.membership.findMany({
    where: { userId },
    orderBy: { joinedAt: 'asc' },
    include: { household: { include: { _count: { select: { memberships: true } } } } },
  });
  return memberships.map((m) => ({
    id: m.household.id,
    name: m.household.name,
    role: m.role,
    memberCount: m.household._count.memberships,
  }));
}

async function findByInviteCode(input) {
  const inviteCode = normalizeInviteCode(input);
  const household = inviteCode
    ? await prisma.household.findUnique({
        where: { inviteCode },
        include: { _count: { select: { memberships: true } } },
      })
    : null;
  if (!household) throw new HttpError(404, 'Toks pakvietimo kodas nerastas');
  return household;
}

// For the "Join <name>?" confirmation page. Shows only the name and member count.
export async function getInvitePreview(userId, code) {
  const household = await findByInviteCode(code);
  const membership = await prisma.membership.findUnique({
    where: { userId_householdId: { userId, householdId: household.id } },
  });
  return { name: household.name, memberCount: household._count.memberships, alreadyMember: !!membership };
}

// Join with an invite code as MEMBER.
export async function joinHousehold(userId, body) {
  const household = await findByInviteCode(body?.inviteCode);
  try {
    await prisma.membership.create({ data: { userId, householdId: household.id, role: 'MEMBER' } });
  } catch (err) {
    // The composite primary key (userId, householdId) makes a second membership impossible.
    if (isUniqueViolation(err)) throw new HttpError(409, 'Tu jau esi šio namų ūkio narys');
    throw err;
  }
  return { id: household.id, name: household.name, role: 'MEMBER', memberCount: household._count.memberships + 1 };
}

// Full details for a member: invite code and member list. The caller is already checked by requireMembership.
export async function getHouseholdDetails(householdId, myRole) {
  const household = await prisma.household.findUnique({
    where: { id: householdId },
    include: { memberships: { include: { user: true }, orderBy: { joinedAt: 'asc' } } },
  });
  return {
    id: household.id,
    name: household.name,
    inviteCode: household.inviteCode,
    role: myRole,
    settings: { undoWindowSeconds: household.undoWindowSeconds },
    members: household.memberships.map((m) => ({ ...publicUser(m.user), role: m.role, joinedAt: m.joinedAt })),
  };
}

// Owner only (checked in the route): change this household's own settings.
// Only this household's row is updated, so other households keep their values.
export async function updateSettings(householdId, body) {
  const undoWindowSeconds = validateUndoWindow(body?.undoWindowSeconds);
  const household = await prisma.household.update({ where: { id: householdId }, data: { undoWindowSeconds } });
  return { undoWindowSeconds: household.undoWindowSeconds };
}

// Leave a household (any member; membership checked in the route).
//   - A MEMBER simply leaves.
//   - The OWNER leaves and ownership passes to the member who joined earliest.
//   - The last person leaving deletes the household with its stations and history (the UI warns first).
// The person's past actions stay in the history under their name: events point to the user,
// not to the membership.
// The household row is locked first, so two people leaving at the same moment are handled one
// after the other: otherwise each could see the other still there and leave the household with
// no members, or hand ownership to someone who is leaving too.
export async function leaveHousehold(userId, householdId) {
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "Household" WHERE id = ${householdId} FOR UPDATE`;

    const me = await tx.membership.findUnique({ where: { userId_householdId: { userId, householdId } } });
    if (!me) throw new HttpError(404, 'Namų ūkis nerastas'); // already left in a parallel request

    const others = await tx.membership.findMany({
      where: { householdId, userId: { not: userId } },
      orderBy: [{ joinedAt: 'asc' }, { userId: 'asc' }],
    });

    if (others.length === 0) {
      await tx.household.delete({ where: { id: householdId } }); // cascades: memberships, stations, events
      return { householdDeleted: true, newOwnerId: null };
    }

    await tx.membership.delete({ where: { userId_householdId: { userId, householdId } } });

    let newOwnerId = null;
    if (me.role === 'OWNER' && !others.some((m) => m.role === 'OWNER')) {
      newOwnerId = others[0].userId;
      await tx.membership.update({
        where: { userId_householdId: { userId: newOwnerId, householdId } },
        data: { role: 'OWNER' },
      });
    }
    return { householdDeleted: false, newOwnerId };
  });
}

// Owner only (checked in the route): replace the code, so old codes and QR photos stop working.
export async function regenerateInviteCode(householdId) {
  const household = await withUniqueInviteCode((inviteCode) =>
    prisma.household.update({ where: { id: householdId }, data: { inviteCode } }),
  );
  return { inviteCode: household.inviteCode };
}
