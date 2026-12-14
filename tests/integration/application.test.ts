import { isolatedTestDatabase } from "../../scripts/test-database";
import assert from "node:assert/strict";
import test, { after } from "node:test";
import { and, eq, inArray, sql } from "drizzle-orm";
import { db } from "../../src/db/client";
import * as s from "../../src/db/schema";
import { createOwnedEdition, deleteOwnedEdition, generateEditionDraw, updateOwnedEdition, revokeEditionDraw, getEditionAppState, getEditionDrawPage, listOwnedEditions, updateEditionParticipant } from "../../src/actions/editionData";
import { createOwnedGroup, createOwnedIsland, deleteOwnedIsland, getAdminAppState, saveOwnedFamilyDraft, deleteOwnedParticipant, updateOwnedParticipant, updateOwnedIsland, getParticipantDeletionImpact, getIslandDeletionImpact } from "../../src/actions/adminData";
import { availableDeliveryChannel, participantPhoneIsValid } from "../../src/lib/contact";
import { renameOwnedFamilyMember } from "../../src/actions/familyNames";
import { sendAdminNotifications } from "../../src/actions/notifications";
import { claimNotificationAttempt, applyWhatsappEvent, updateNotificationLog } from "../../src/db/queries/notifications";
import { getOwnedAssignment, getRevealPreparation, listDeliveryAssignmentsForDraw, openRevealAssignment } from "../../src/db/queries/assignments";
import { createRevealToken, decryptRevealToken, encryptRevealToken, hashRevealToken } from "../../src/lib/tokens";
import { POST as resolve } from "../../src/pages/api/reveal/resolve";
import { POST as open } from "../../src/pages/api/reveal/open";
import type { APIRoute } from "astro";

if (process.env.DATABASE_URL !== isolatedTestDatabase(process.env.TEST_DATABASE_URL)) throw new Error("DATABASE_URL debe coincidir con TEST_DATABASE_URL.");

after(async () => { await db.$client.end(); });

async function fixture(work: (data: Awaited<ReturnType<typeof seed>>) => Promise<void>) {
  const data = await seed();
  try { await work(data); }
  finally {
    await db.delete(s.families).where(eq(s.families.id, data.family.id));
    await db.delete(s.adminUsers).where(eq(s.adminUsers.id, data.admin.id));
  }
}

function hasSqlState(error: unknown, sqlState: string) {
  const seen = new Set<object>();
  let current = error;
  while (current && typeof current === "object" && !seen.has(current)) {
    seen.add(current);
    if ("code" in current && current.code === sqlState) return true;
    current = "cause" in current ? current.cause : undefined;
  }
  return false;
}

async function seed() {
  const [admin] = await db.insert(s.adminUsers).values({ email: `${crypto.randomUUID()}@example.invalid`, name: "Integration" }).returning();
  const [family] = await db.insert(s.families).values({ name: "Integration", slug: crypto.randomUUID(), ownerAdminId: admin.id }).returning();
  const islands = await db.insert(s.familyIslands).values([1, 2, 3].map((i) => ({ familyId: family.id, name: `Unit ${i}` }))).returning();
  const people = await db.insert(s.participants).values(islands.map((island, i) => ({ familyId: family.id, familyIslandId: island.id, name: `Person ${i}`, email: `person${i}@example.invalid`, preferredChannel: "email" as const }))).returning();
  const edition = await createOwnedEdition(admin.id, { familyId: family.id, name: "Reyes familiar" });
  return { admin, family, islands, people, edition };
}

const generation = (data: Awaited<ReturnType<typeof seed>>) => generateEditionDraw({ editionId: data.edition.id, generatedByAdminId: data.admin.id });

test("registered administrators share the census, editions, mutations and delivery access", async () => fixture(async (data) => {
  const [other] = await db.insert(s.adminUsers).values({ email: `${crypto.randomUUID()}@example.invalid`, name: "Second administrator" }).returning();
  try {
    assert.deepEqual(await getAdminAppState(other.id), await getAdminAppState(data.admin.id));
    assert.equal((await listOwnedEditions(other.id))[0].edition.id, data.edition.id);
    assert.equal((await getEditionAppState(other.id, data.edition.id)).family.id, data.family.id);
    await assert.rejects(createOwnedGroup(other.id, { name: "Duplicate" }), { code: "FAMILY_ALREADY_EXISTS" });
    await updateOwnedParticipant(other.id, data.people[0].id, { email: "shared@example.invalid" });
    await updateOwnedIsland(other.id, data.islands[0].id, { name: "Shared household" });
    const beforeRename = await getAdminAppState(data.admin.id);
    await renameOwnedFamilyMember(other.id, data.family.id, { revision: beforeRename.revision!, kind: "participant", id: data.people[0].id, name: "Shared person" });
    const shared = await getAdminAppState(data.admin.id);
    assert.equal(shared.participants.find(p => p.id === data.people[0].id)?.email, "shared@example.invalid");
    assert.equal(shared.participants.find(p => p.id === data.people[0].id)?.name, "Shared person");
    assert.equal(shared.islands.find(i => i.id === data.islands[0].id)?.name, "Shared household");
    await updateOwnedEdition(other.id, data.edition.id, { name: "Shared edition" });
    await updateEditionParticipant(other.id, data.edition.id, data.people[0].id, { enabled: true, canGive: true, canReceive: true, preferredChannel: "email" });
    const { draw } = await generateEditionDraw({ editionId: data.edition.id, generatedByAdminId: other.id });
    assert.equal(draw.generatedByAdminId, other.id);
    assert.equal((await getEditionAppState(data.admin.id, data.edition.id, "deliveries")).deliveries.length, data.people.length);
    const [assignment] = await db.select().from(s.assignments).where(eq(s.assignments.drawId, draw.id));
    assert.ok(await getOwnedAssignment(assignment.id, data.admin.id));
    assert.ok(await getOwnedAssignment(assignment.id, other.id));
    assert.equal(await getOwnedAssignment(assignment.id, crypto.randomUUID()), null);
    const sent = await sendAdminNotifications({ admin: other, editionId: data.edition.id, mode: "pending", scope: "all", idempotencyKey: crypto.randomUUID() }, {
      email: async () => ({ ok: true, providerMessageId: crypto.randomUUID() }),
      whatsapp: async () => { throw new Error("Unexpected WhatsApp call"); }
    });
    assert.equal(sent.sent, data.people.length);
    await revokeEditionDraw({ adminId: data.admin.id, editionId: data.edition.id, drawId: draw.id, confirmation: "ANULAR REPARTO" });
    await deleteOwnedParticipant(other.id, data.people[0].id, "ELIMINAR PERSONA");
    assert.equal((await getAdminAppState(data.admin.id)).participants.length, data.people.length - 1);
  } finally {
    // Historical actor references must be removed before deleting this account.
    await db.delete(s.families).where(eq(s.families.id, data.family.id));
    await db.delete(s.adminUsers).where(eq(s.adminUsers.id, other.id));
  }
}));

test("unregistered identities cannot read or mutate shared data", async () => fixture(async (data) => {
  const unknown = crypto.randomUUID();
  assert.equal((await getAdminAppState(unknown)).family, null);
  assert.deepEqual(await listOwnedEditions(unknown), []);
  await assert.rejects(getEditionAppState(unknown, data.edition.id), { code: "EDITION_NOT_FOUND" });
  await assert.rejects(createOwnedGroup(unknown, { name: "Forbidden" }), { code: "ADMIN_FORBIDDEN" });
  await assert.rejects(createOwnedEdition(unknown, { familyId: data.family.id, name: "Forbidden" }), { code: "FAMILY_NOT_FOUND" });
  await assert.rejects(sendAdminNotifications({ admin: { id: unknown, email: "unknown@example.invalid" }, editionId: data.edition.id, mode: "pending", scope: "all", idempotencyKey: crypto.randomUUID() }), { code: "DRAW_NOT_FOUND" });
}));

test("concurrent first-time setup creates only one shared family", async () => {
  const admins = await db.insert(s.adminUsers).values([1, 2].map(i => ({ email: `${crypto.randomUUID()}@example.invalid`, name: `Setup ${i}` }))).returning();
  try {
    const results = await Promise.allSettled(admins.map(a => createOwnedGroup(a.id, { name: "Shared family" })));
    assert.equal(results.filter(r => r.status === "fulfilled").length, 1);
    const failure = results.find(r => r.status === "rejected") as PromiseRejectedResult;
    assert.equal(failure.reason.code, "FAMILY_ALREADY_EXISTS");
    assert.equal((await db.select().from(s.families)).length, 1);
    assert.deepEqual(await getAdminAppState(admins[0].id), await getAdminAppState(admins[1].id));
  } finally {
    await db.delete(s.families);
    for (const a of admins) await db.delete(s.adminUsers).where(eq(s.adminUsers.id, a.id));
  }
});

function requestContext(token: string) {
  return { request: new Request("https://app.example.invalid/api/reveal", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token }) }) } as Parameters<APIRoute>[0];
}

test("concurrent generation produces exactly one current draw and locks editing", async () => fixture(async (data) => {
  const attempts = await Promise.allSettled([generation(data), generation(data)]);
  assert.equal(attempts.filter((result) => result.status === "fulfilled").length, 1);
  const rows = await db.select().from(s.draws).where(eq(s.draws.editionId, data.edition.id));
  assert.equal(rows.length, 1);
  await assert.rejects(updateOwnedEdition(data.admin.id, data.edition.id, { name: "Changed" }), { code: "EDITION_LOCKED" });
  await assert.rejects(updateOwnedEdition(crypto.randomUUID(), data.edition.id, { name: "Foreign" }), { code: "EDITION_NOT_FOUND" });
}));

test("baby-only editions assign two distinct people from distinct outside units and enforce assignment uniqueness", async () => fixture(async (data) => {
  const [baby] = await db.insert(s.participants).values({
    familyId: data.family.id, familyIslandId: data.islands[0].id, name: "Synthetic baby", isBaby: true,
    email: null, phone: null, preferredChannel: null
  }).returning();
  await db.insert(s.editionParticipants).values({
    editionId: data.edition.id, participantId: baby.id, enabled: true, canGive: false, canReceive: true,
    canGiveToBabies: false, isBaby: true, preferredChannel: null
  });
  await assert.rejects(
    db.update(s.editionParticipants).set({ canGiveToBabies: true }).where(eq(s.editionParticipants.participantId, baby.id)),
    (error: unknown) => hasSqlState(error, "23514")
  );
  for (const [index, person] of data.people.entries()) {
    await db.update(s.editionParticipants).set(index > 0
      ? { canGive: false, canReceive: false, canGiveToBabies: true }
      : { enabled: false, canGive: false, canReceive: false })
      .where(eq(s.editionParticipants.participantId, person.id));
  }
  const { draw } = await generation(data);
  const babyAssignments = await db.select().from(s.assignments)
    .where(and(eq(s.assignments.drawId, draw.id), eq(s.assignments.kind, "baby")));
  assert.equal(babyAssignments.length, 2);
  assert.equal(new Set(babyAssignments.map(({ giverId }) => giverId)).size, 2);
  const snapshots = await db.select().from(s.drawParticipants).where(eq(s.drawParticipants.drawId, draw.id));
  const snapshotById = new Map(snapshots.map((snapshot) => [snapshot.id, snapshot]));
  const babySnapshot = snapshots.find(({ sourceParticipantId }) => sourceParticipantId === baby.id)!;
  assert.ok(babyAssignments.every(({ giverId }) =>
    snapshotById.get(giverId)?.sourceFamilyIslandId !== babySnapshot.sourceFamilyIslandId
  ));
  const deliveries = (await getEditionAppState(data.admin.id, data.edition.id, "deliveries")).deliveries;
  assert.equal(deliveries.length, 2);
  assert.ok(deliveries.every(({ kind }) => kind === "baby"));
  assert.deepEqual(deliveries.map(({ receiverName }) => receiverName).sort(), [
    `${baby.name} - Regalo 1`, `${baby.name} - Regalo 2`
  ]);
  const emailKinds: Array<"adult" | "baby" | undefined> = [];
  await sendAdminNotifications({
    admin: data.admin, editionId: data.edition.id, mode: "pending", scope: "all", idempotencyKey: crypto.randomUUID()
  }, {
    email: async (message) => {
      emailKinds.push(message.kind);
      return { ok: true, providerMessageId: crypto.randomUUID() };
    },
    whatsapp: async () => { throw new Error("Unexpected WhatsApp call"); }
  });
  assert.deepEqual(emailKinds, ["baby", "baby"]);
  const [assignment] = babyAssignments;
  await assert.rejects(db.insert(s.assignments).values({
    drawId: assignment.drawId, giverId: assignment.giverId, receiverId: babyAssignments[1].receiverId,
    kind: "baby", revealTokenHash: crypto.randomUUID().replaceAll("-", "")
  }), (error: unknown) => hasSqlState(error, "23505"));
}));

test("mixed draws keep adult roles and add one baby gift per selected adult", async () => fixture(async (data) => {
  const [fourthIsland] = await db.insert(s.familyIslands).values({
    familyId: data.family.id, name: "Unit 4"
  }).returning();
  const [fourthAdult] = await db.insert(s.participants).values({
    familyId: data.family.id, familyIslandId: fourthIsland.id, name: "Person 4",
    email: "person4@example.invalid", preferredChannel: "email"
  }).returning();
  await db.insert(s.editionIslandConfigs).values({ editionId: data.edition.id, familyIslandId: fourthIsland.id, enabled: true });
  await db.insert(s.editionParticipants).values({
    editionId: data.edition.id, participantId: fourthAdult.id, enabled: true, canGive: true, canReceive: true,
    canGiveToBabies: true, isBaby: false, preferredChannel: "email"
  });
  const [babyIsland] = await db.insert(s.familyIslands).values({
    familyId: data.family.id, name: "Baby unit"
  }).returning();
  await db.insert(s.editionIslandConfigs).values({ editionId: data.edition.id, familyIslandId: babyIsland.id, enabled: true });
  const babies = await db.insert(s.participants).values(["Synthetic baby A", "Synthetic baby B"].map((name) => ({
    familyId: data.family.id, familyIslandId: babyIsland.id, name, isBaby: true,
    email: null, phone: null, preferredChannel: null
  }))).returning();
  await db.insert(s.editionParticipants).values(babies.map((baby) => ({
    editionId: data.edition.id, participantId: baby.id, enabled: true, canGive: false, canReceive: true,
    canGiveToBabies: false, isBaby: true, preferredChannel: null
  })));
  const adults = [...data.people, fourthAdult];
  await db.update(s.editionParticipants).set({ canGiveToBabies: true })
    .where(inArray(s.editionParticipants.participantId, adults.map(({ id }) => id)));
  const { draw, adultAssignmentCount, babyAssignmentCount } = await generation(data);
  assert.equal(adultAssignmentCount, 4);
  assert.equal(babyAssignmentCount, 4);
  const rows = await db.select().from(s.assignments).where(eq(s.assignments.drawId, draw.id));
  assert.equal(rows.filter(({ kind }) => kind === "adult").length, 4);
  const babyRows = rows.filter(({ kind }) => kind === "baby");
  assert.equal(new Set(babyRows.map(({ giverId }) => giverId)).size, 4);
  const snapshots = await db.select().from(s.drawParticipants).where(eq(s.drawParticipants.drawId, draw.id));
  const snapshotById = new Map(snapshots.map((snapshot) => [snapshot.id, snapshot]));
  for (const baby of babies) {
    const babySnapshot = snapshots.find(({ sourceParticipantId }) => sourceParticipantId === baby.id)!;
    const received = babyRows.filter(({ receiverId }) => receiverId === babySnapshot.id);
    assert.equal(received.length, 2);
    const giverIslands = received.map(({ giverId }) => snapshotById.get(giverId)?.sourceFamilyIslandId);
    assert.equal(new Set(giverIslands).size, 2);
    assert.ok(giverIslands.every((islandId) => islandId !== babyIsland.id));
  }
  const assignment = rows.find(({ kind }) => kind === "adult")!;
  const [unusedGiver] = await db.insert(s.drawParticipants).values({
    drawId: draw.id, name: "Synthetic unused adult", email: null, phone: null, preferredChannel: null,
    isBaby: false, familyIslandName: "Synthetic unit", canGive: false, canReceive: false, canGiveToBabies: false
  }).returning();
  await assert.rejects(db.insert(s.assignments).values({
    drawId: assignment.drawId, giverId: assignment.giverId, receiverId: assignment.receiverId,
    kind: "adult", revealTokenHash: crypto.randomUUID().replaceAll("-", "")
  }), (error: unknown) => hasSqlState(error, "23505"));
  await assert.rejects(db.insert(s.assignments).values({
    drawId: assignment.drawId, giverId: unusedGiver.id, receiverId: assignment.receiverId,
    kind: "adult", revealTokenHash: crypto.randomUUID().replaceAll("-", "")
  }), (error: unknown) => hasSqlState(error, "23505"));
}));

test("partial participant options preserve other fields, reject invalid roles and avoid no-op writes", async () => fixture(async (data) => {
  const [before] = await db.select().from(s.editionParticipants).where(eq(s.editionParticipants.participantId, data.people[0].id));
  const unchanged = await updateEditionParticipant(data.admin.id, data.edition.id, data.people[0].id, { enabled: true });
  assert.equal(unchanged.updatedAt.getTime(), before.updatedAt.getTime());
  const changed = await updateEditionParticipant(data.admin.id, data.edition.id, data.people[0].id, { canGive: false });
  assert.equal(changed.canReceive, true);
  assert.equal(changed.preferredChannel, "email");
  await assert.rejects(updateEditionParticipant(data.admin.id, data.edition.id, data.people[0].id, { canReceive: false }), { code: "PARTICIPANT_WITHOUT_ROLE" });
  const disabled = await updateEditionParticipant(data.admin.id, data.edition.id, data.people[0].id, { enabled: false, canReceive: false });
  assert.equal(disabled.enabled, false);
  assert.equal(disabled.canReceive, false);
  await db.update(s.editionParticipants).set({ preferredChannel: "manual" }).where(eq(s.editionParticipants.id, disabled.id));
  const legacy = await updateEditionParticipant(data.admin.id, data.edition.id, data.people[0].id, { canReceive: true });
  assert.equal(legacy.preferredChannel, null);
  assert.equal(legacy.enabled, false);
}));

test("notification reservation and concurrent status events preserve invariants", async () => fixture(async (data) => {
  const { draw } = await generation(data);
  const [assignment] = await db.select().from(s.assignments).where(eq(s.assignments.drawId, draw.id));
  const input = { assignmentId: assignment.id, channel: "whatsapp" as const, recipient: "+34000000000", mode: "pending" as const, idempotencyKey: crypto.randomUUID() };
  const results = await Promise.all([claimNotificationAttempt(input), claimNotificationAttempt({ ...input, idempotencyKey: crypto.randomUUID() })]);
  assert.equal(results.filter(Boolean).length, 1);
  const log = results.find(Boolean)!;
  await updateNotificationLog(log.id, { status: "sent", providerMessageId: `synthetic-${log.id}` });
  await Promise.all([applyWhatsappEvent(`synthetic-${log.id}`, "read"), applyWhatsappEvent(`synthetic-${log.id}`, "sent")]);
  const [current] = await db.select().from(s.notificationLogs).where(eq(s.notificationLogs.id, log.id));
  assert.equal(current.status, "read");
}));

test("a revocation during the final delivery cannot reactivate tokens", async () => fixture(async (data) => {
  const { draw } = await generation(data);
  let delivered = 0;
  const result = await sendAdminNotifications({ admin: data.admin, editionId: data.edition.id, mode: "pending", scope: "all", idempotencyKey: crypto.randomUUID() }, {
    email: async () => {
      delivered++;
      if (delivered === data.people.length) await revokeEditionDraw({ adminId: data.admin.id, editionId: data.edition.id, drawId: draw.id, confirmation: "ANULAR REPARTO" });
      return { ok: true, providerMessageId: crypto.randomUUID() };
    },
    whatsapp: async () => { throw new Error("Unexpected WhatsApp call"); }
  });
  assert.equal(result.allCovered, false);
  const [current] = await db.select().from(s.draws).where(eq(s.draws.id, draw.id));
  assert.equal(current.status, "revoked");
  const [assignment] = await db.select().from(s.assignments).where(eq(s.assignments.drawId, draw.id));
  assert.equal(await getRevealPreparation(assignment.revealTokenHash), null);
}));

test("stale drafts are rejected and invalid drafts roll back all changes", async () => fixture(async (data) => {
  const state = await getAdminAppState(data.admin.id);
  const draft = {
    revision: state.revision!, confirmedParticipantDeletionIds: [], confirmedIslandDeletionIds: [],
    islands: state.islands.map((i) => ({ clientId: i.id, id: i.id, name: i.name, color: i.color ?? "#d6a84f" })),
    participants: state.participants.map((p) => ({ clientId: p.id, id: p.id, familyIslandClientId: p.familyIslandId, name: p.name, email: p.email ?? "", phone: p.phone ?? "", preferredChannel: p.preferredChannel === "manual" ? null : p.preferredChannel, isBaby: p.isBaby, sortOrder: p.sortOrder }))
  };
  const updated = await saveOwnedFamilyDraft(data.admin.id, data.family.id, draft);
  await assert.rejects(saveOwnedFamilyDraft(data.admin.id, data.family.id, draft), { code: "FAMILY_DRAFT_STALE" });
  const invalid = { ...draft, revision: updated.revision, islands: draft.islands.map((i) => ({ ...i, name: "Must roll back" })), participants: draft.participants.map((p) => ({ ...p, familyIslandClientId: "missing" })) };
  await assert.rejects(saveOwnedFamilyDraft(data.admin.id, data.family.id, invalid), { code: "ISLAND_MISMATCH" });
  const [island] = await db.select().from(s.familyIslands).where(eq(s.familyIslands.id, data.islands[0].id));
  assert.notEqual(island.name, "Must roll back");
}));

test("individual renames preserve other fields and serialize with family drafts", async () => fixture(async (data) => {
  const state = await getAdminAppState(data.admin.id);
  const person = state.participants[0];
  const renamed = await renameOwnedFamilyMember(data.admin.id, data.family.id, {
    revision: state.revision!, kind: "participant", id: person.id, name: "Renamed person"
  });
  const afterPerson = await getAdminAppState(data.admin.id);
  assert.equal(renamed.revision, afterPerson.revision);
  const saved = afterPerson.participants.find(({ id }) => id === person.id)!;
  assert.deepEqual({ ...saved, name: person.name, updatedAt: person.updatedAt }, person);
  assert.equal(saved.name, "Renamed person");
  await assert.rejects(renameOwnedFamilyMember(data.admin.id, data.family.id, {
    revision: state.revision!, kind: "participant", id: person.id, name: "Stale name"
  }), { code: "FAMILY_DRAFT_STALE" });
  await assert.rejects(renameOwnedFamilyMember(crypto.randomUUID(), data.family.id, {
    revision: renamed.revision, kind: "participant", id: person.id, name: "Foreign name"
  }), { code: "FAMILY_NOT_FOUND" });
  await assert.rejects(renameOwnedFamilyMember(data.admin.id, data.family.id, {
    revision: renamed.revision, kind: "island", id: crypto.randomUUID(), name: "Missing unit"
  }), { code: "ISLAND_NOT_FOUND" });
  const renamedIsland = await renameOwnedFamilyMember(data.admin.id, data.family.id, {
    revision: renamed.revision, kind: "island", id: data.islands[0].id, name: "Renamed unit"
  });
  const current = await getAdminAppState(data.admin.id);
  assert.equal(current.revision, renamedIsland.revision);
  assert.equal(current.islands.find(({ id }) => id === data.islands[0].id)!.name, "Renamed unit");
  const draft = {
    revision: renamedIsland.revision, confirmedParticipantDeletionIds: [], confirmedIslandDeletionIds: [],
    islands: current.islands.map((i) => ({ clientId: i.id, id: i.id, name: i.name, color: i.color ?? "#d6a84f" })),
    participants: current.participants.map((p) => ({ clientId: p.id, id: p.id, familyIslandClientId: p.familyIslandId, name: p.name, email: p.email ?? "", phone: p.phone ?? "", preferredChannel: p.preferredChannel === "manual" ? null : p.preferredChannel, isBaby: p.isBaby, sortOrder: p.sortOrder }))
  };
  const savedDraft = await saveOwnedFamilyDraft(data.admin.id, data.family.id, draft);
  const finalState = await getAdminAppState(data.admin.id);
  assert.equal(savedDraft.revision, finalState.revision);
  assert.equal(finalState.participants.find(({ id }) => id === person.id)!.name, "Renamed person");
  assert.equal(finalState.islands.find(({ id }) => id === data.islands[0].id)!.name, "Renamed unit");
}));

test("incremental contacts preserve the census revision and reject stale or foreign family writes", async () => fixture(async (data) => {
  const before = await getAdminAppState(data.admin.id, { editions: false });
  const saved = await updateOwnedParticipant(data.admin.id, data.people[0].id, { email: "changed@example.invalid" }, { familyId: data.family.id, revision: before.revision! });
  const after = await getAdminAppState(data.admin.id, { editions: false });
  assert.equal(saved.revision, after.revision);
  assert.equal(after.participants.find(person => person.id === data.people[0].id)?.email, "changed@example.invalid");
  await assert.rejects(updateOwnedParticipant(data.admin.id, data.people[0].id, { email: "stale@example.invalid" }, { familyId: data.family.id, revision: before.revision! }), { code: "FAMILY_DRAFT_STALE" });
  await assert.rejects(updateOwnedParticipant(crypto.randomUUID(), data.people[0].id, { email: "foreign@example.invalid" }, { familyId: data.family.id, revision: after.revision! }), { code: "FAMILY_NOT_FOUND" });
}));

test("public reveal preserves secrecy before opening and rejects revoked links", async () => fixture(async (data) => {
  const { draw } = await generation(data);
  const [assignment] = await db.select().from(s.assignments).where(eq(s.assignments.drawId, draw.id));
  const token = decryptRevealToken(assignment.revealTokenCiphertext!);
  const preparation = await resolve(requestContext(token)) as Response;
  assert.equal(preparation.status, 200);
  assert.equal((await preparation.json()).data.receiverName, undefined);
  const response = await open(requestContext(token)) as Response;
  assert.equal(response.status, 200);
  assert.equal(typeof (await response.json()).data.receiverName, "string");
  const [opened] = await db.select().from(s.assignments).where(eq(s.assignments.id, assignment.id));
  assert.ok(opened.openedAt);
  await revokeEditionDraw({ adminId: data.admin.id, editionId: data.edition.id, drawId: draw.id, confirmation: "ANULAR REPARTO" });
  assert.equal((await open(requestContext(token)) as Response).status, 404);
}));

test("persisted baby gifts have stable private numbering shared by individual links and the delivery panel", async () => fixture(async (data) => {
  const [fourthAdult] = await db.insert(s.participants).values({
    familyId: data.family.id, familyIslandId: data.islands[1].id, name: "Fourth giver",
    email: "fourth@example.invalid", preferredChannel: "email"
  }).returning();
  const babies = await db.insert(s.participants).values([0, 2].map(islandIndex => ({
    familyId: data.family.id, familyIslandId: data.islands[islandIndex].id, name: "Same baby",
    isBaby: true, email: null, phone: null, preferredChannel: null
  }))).returning();
  const otherEdition = await createOwnedEdition(data.admin.id, { familyId: data.family.id, name: "Other edition" });
  const adults = [data.people[1], data.people[2], fourthAdult, data.people[0]];
  const persistedAt = new Date("2025-01-01T00:00:00.000Z");
  const previouslyOpenedAt = new Date("2025-01-02T00:00:00.000Z");
  const fixtures = [];
  for (const [index, status] of (["revoked", "generated", "sent"] as const).entries()) {
    const [draw] = await db.insert(s.draws).values({
      editionId: status === "sent" ? otherEdition.id : data.edition.id,
      attemptNumber: status === "generated" ? 2 : 1, status, generatedByAdminId: data.admin.id,
      createdAt: persistedAt
    }).returning();
    const snapshots = await db.insert(s.drawParticipants).values([...adults, ...babies].map((person, personIndex) => ({
      drawId: draw.id, sourceParticipantId: person.id, sourceFamilyIslandId: person.familyIslandId,
      name: personIndex === 0 ? "Same baby" : person.name, email: person.email, phone: person.phone,
      preferredChannel: person.preferredChannel, isBaby: person.isBaby, familyIslandName: "Synthetic household",
      canGive: !person.isBaby, canReceive: true, canGiveToBabies: !person.isBaby, createdAt: persistedAt
    }))).returning();
    const assignmentValues = [4, 3, 2, 1, 0].map((position) => {
      const token = createRevealToken();
      const isAdult = position === 0;
      return {
        id: `00000000-0000-4000-8000-${(index * 100 + position).toString(16).padStart(12, "0")}`,
        drawId: draw.id, giverId: snapshots[isAdult ? 1 : position - 1].id,
        receiverId: snapshots[isAdult ? 0 : position <= 2 ? 4 : 5].id,
        kind: isAdult ? "adult" as const : "baby" as const,
        revealTokenHash: hashRevealToken(token), revealTokenCiphertext: encryptRevealToken(token),
        createdAt: new Date(persistedAt.getTime() - position * 1000), tokenCreatedAt: persistedAt,
        openedAt: position === 4 ? previouslyOpenedAt : null
      };
    });
    const rows = await db.insert(s.assignments).values(assignmentValues).returning();
    fixtures.push({ draw, snapshots, rows });
  }
  for (const { draw, snapshots, rows } of fixtures) {
    const before = await db.select().from(s.assignments).where(eq(s.assignments.drawId, draw.id)).orderBy(s.assignments.id);
    const expected = new Map(rows.map(row => {
      const receiver = snapshots.find(snapshot => snapshot.id === row.receiverId)!;
      const siblings = rows.filter(sibling => sibling.kind === "baby" && sibling.receiverId === row.receiverId)
        .sort((left, right) => left.id.localeCompare(right.id));
      return [row.id, row.kind === "baby" ? `${receiver.name} - Regalo ${siblings.findIndex(sibling => sibling.id === row.id) + 1}` : receiver.name];
    }));
    const panel = await listDeliveryAssignmentsForDraw(draw.id);
    for (const row of panel) assert.equal(row.receiverName, expected.get(row.assignment.id));
    if (draw.status !== "revoked") {
      const adminPanel = (await getEditionAppState(data.admin.id, draw.editionId, "deliveries")).deliveries;
      assert.deepEqual(new Map(adminPanel.map(row => [row.id, row.receiverName])), expected);
    }
    for (const row of rows) {
      const token = decryptRevealToken(row.revealTokenCiphertext!);
      const preparation = await getRevealPreparation(row.revealTokenHash);
      const response = await resolve(requestContext(token)) as Response;
      if (draw.status === "revoked") {
        assert.equal(preparation, null);
        assert.equal(response.status, 404);
      } else {
        assert.deepEqual(preparation, {
          assignmentId: row.id, giverName: snapshots.find(snapshot => snapshot.id === row.giverId)!.name,
          kind: row.kind, alreadyOpened: row.openedAt !== null
        });
        assert.equal(response.status, 200);
        assert.deepEqual((await response.json()).data, {
          giverName: preparation!.giverName, kind: row.kind, alreadyOpened: row.openedAt !== null
        });
      }
    }
    assert.deepEqual(await db.select().from(s.assignments).where(eq(s.assignments.drawId, draw.id)).orderBy(s.assignments.id), before);
    for (const row of rows) {
      const token = decryptRevealToken(row.revealTokenCiphertext!);
      if (draw.status === "revoked") {
        assert.equal(await openRevealAssignment(row.revealTokenHash), null);
        assert.equal((await open(requestContext(token)) as Response).status, 404);
        continue;
      }
      const firstOpens = await Promise.all([
        openRevealAssignment(row.revealTokenHash), openRevealAssignment(row.revealTokenHash)
      ]);
      assert.equal(firstOpens.filter(result => result?.firstOpen).length, row.openedAt ? 0 : 1);
      for (const result of firstOpens) assert.equal(result?.receiverName, expected.get(row.id));
      const [opened] = await db.select().from(s.assignments).where(eq(s.assignments.id, row.id));
      assert.ok(opened.openedAt);
      if (row.openedAt) assert.deepEqual(opened.openedAt, previouslyOpenedAt);
      assert.deepEqual({ ...opened, openedAt: row.openedAt }, row);
      const response = await open(requestContext(token)) as Response;
      assert.equal(response.status, 200);
      assert.deepEqual(await response.json(), { ok: true, data: { receiverName: expected.get(row.id) } });
      assert.equal((await getRevealPreparation(row.revealTokenHash))?.alreadyOpened, true);
      assert.deepEqual(await openRevealAssignment(row.revealTokenHash), { id: row.id, receiverName: expected.get(row.id), firstOpen: false });
      const [reopened] = await db.select().from(s.assignments).where(eq(s.assignments.id, row.id));
      assert.deepEqual(reopened, opened);
    }
    const panelAgain = await listDeliveryAssignmentsForDraw(draw.id);
    assert.deepEqual(new Map(panelAgain.map(row => [row.assignment.id, row.receiverName])), expected);
    assert.deepEqual(await db.select().from(s.drawParticipants).where(eq(s.drawParticipants.drawId, draw.id)).orderBy(s.drawParticipants.id),
      [...snapshots].sort((left, right) => left.id.localeCompare(right.id)));
    if (draw.status === "revoked") {
      assert.deepEqual(await db.select().from(s.assignments).where(eq(s.assignments.drawId, draw.id)).orderBy(s.assignments.id), before);
    }
  }
}));

test("participant deletion removes impacted attempts atomically", async () => fixture(async (data) => {
  await generation(data);
  await deleteOwnedParticipant(data.admin.id, data.people[0].id, "ELIMINAR PERSONA");
  const attempts = await db.select().from(s.draws).where(eq(s.draws.editionId, data.edition.id));
  assert.equal(attempts.length, 0);
  const [edition] = await db.select().from(s.drawEditions).where(eq(s.drawEditions.id, data.edition.id));
  assert.equal(edition.status, "ready");
}));

test("edition deletion requires confirmation and a registered administrator", async () => fixture(async (data) => {
  await assert.rejects(deleteOwnedEdition(data.admin.id, data.edition.id, false), { code: "CONFIRMATION_REQUIRED" });
  await assert.rejects(deleteOwnedEdition(crypto.randomUUID(), data.edition.id, true), { code: "EDITION_NOT_FOUND" });
  await assert.rejects(deleteOwnedEdition(data.admin.id, crypto.randomUUID(), true), { code: "EDITION_NOT_FOUND" });
  assert.equal((await getEditionAppState(data.admin.id, data.edition.id)).edition.id, data.edition.id);
}));

test("edition deletion cascades its history while preserving census, other editions and audit", async () => fixture(async (data) => {
  const first = await generation(data);
  await revokeEditionDraw({ adminId: data.admin.id, editionId: data.edition.id, drawId: first.draw.id, confirmation: "ANULAR REPARTO" });
  const second = await generation(data);
  const drawIds = [first.draw.id, second.draw.id];
  const assignments = await db.select().from(s.assignments).where(inArray(s.assignments.drawId, drawIds));
  const tokens = assignments.map(a => decryptRevealToken(a.revealTokenCiphertext!));
  const notifications = await db.insert(s.notificationLogs).values(assignments.map(a => ({
    assignmentId: a.id, channel: "email" as const, recipient: "synthetic@example.invalid", status: "sent" as const
  }))).returning();
  await db.insert(s.exclusionRules).values({
    editionId: data.edition.id, fromParticipantId: data.people[0].id, toParticipantId: data.people[1].id
  });
  await db.update(s.drawEditions).set({ status: "sent" }).where(eq(s.drawEditions.id, data.edition.id));
  const other = await createOwnedEdition(data.admin.id, { familyId: data.family.id, name: "Keep" });
  const otherDraw = await generateEditionDraw({ editionId: other.id, generatedByAdminId: data.admin.id });
  const beforeOther = await getEditionAppState(data.admin.id, other.id);
  const beforeFamily = await db.select().from(s.families).where(eq(s.families.id, data.family.id));
  const beforePeople = await db.select().from(s.participants).where(eq(s.participants.familyId, data.family.id));
  const beforeIslands = await db.select().from(s.familyIslands).where(eq(s.familyIslands.familyId, data.family.id));
  const beforeAudit = await db.select().from(s.auditEvents).where(eq(s.auditEvents.editionId, data.edition.id));
  assert.ok(beforeAudit.length > 0);

  assert.deepEqual(await deleteOwnedEdition(data.admin.id, data.edition.id, true), { deletedEditionId: data.edition.id });
  for (const [table, column] of [
    [s.drawEditions, s.drawEditions.id], [s.editionParticipants, s.editionParticipants.editionId],
    [s.editionIslandConfigs, s.editionIslandConfigs.editionId], [s.drawRules, s.drawRules.editionId],
    [s.exclusionRules, s.exclusionRules.editionId], [s.draws, s.draws.editionId]
  ] as const) {
    assert.deepEqual(await db.select().from(table).where(eq(column, data.edition.id)), []);
  }
  for (const table of [s.drawParticipants, s.assignments]) {
    assert.deepEqual(await db.select().from(table).where(inArray(table.drawId, drawIds)), []);
  }
  assert.deepEqual(await db.select().from(s.notificationLogs).where(inArray(s.notificationLogs.id, notifications.map(n => n.id))), []);
  for (const token of tokens) {
    assert.equal((await resolve(requestContext(token)) as Response).status, 404);
    assert.equal((await open(requestContext(token)) as Response).status, 404);
  }
  assert.deepEqual(await db.select().from(s.families).where(eq(s.families.id, data.family.id)), beforeFamily);
  assert.deepEqual(await db.select().from(s.participants).where(eq(s.participants.familyId, data.family.id)), beforePeople);
  assert.deepEqual(await db.select().from(s.familyIslands).where(eq(s.familyIslands.familyId, data.family.id)), beforeIslands);
  assert.deepEqual(await getEditionAppState(data.admin.id, other.id), beforeOther);
  assert.equal((await db.select().from(s.draws).where(eq(s.draws.id, otherDraw.draw.id))).length, 1);
  assert.deepEqual(await db.select().from(s.auditEvents).where(eq(s.auditEvents.editionId, data.edition.id)), beforeAudit);
  const replacement = await createOwnedEdition(data.admin.id, { familyId: data.family.id, name: "Replacement" });
  assert.equal(replacement.name, "Replacement");
}));

test("any registered administrator can delete editions in any lifecycle state", async () => fixture(async (data) => {
  const [other] = await db.insert(s.adminUsers).values({ email: `${crypto.randomUUID()}@example.invalid`, name: "Other admin" }).returning();
  try {
    for (const status of ["ready", "drawn", "sent", "archived"] as const) {
      const edition = await createOwnedEdition(data.admin.id, { familyId: data.family.id, name: `Edition ${status}` });
      await db.update(s.drawEditions).set({ status }).where(eq(s.drawEditions.id, edition.id));
      await deleteOwnedEdition(other.id, edition.id, true);
      assert.deepEqual(await db.select().from(s.drawEditions).where(eq(s.drawEditions.id, edition.id)), []);
    }
  } finally {
    await db.delete(s.adminUsers).where(eq(s.adminUsers.id, other.id));
  }
}));

test("concurrent deletion and generation cannot leave an orphaned draw", async () => fixture(async (data) => {
  const results = await Promise.allSettled([
    deleteOwnedEdition(data.admin.id, data.edition.id, true),
    generation(data)
  ]);
  assert.equal(results[0].status, "fulfilled");
  if (results[1].status === "rejected") assert.equal(results[1].reason.code, "EDITION_NOT_FOUND");
  assert.deepEqual(await db.select().from(s.draws).where(eq(s.draws.editionId, data.edition.id)), []);
  await assert.rejects(deleteOwnedEdition(data.admin.id, data.edition.id, true), { code: "EDITION_NOT_FOUND" });
}));

test("deletion during an in-flight delivery cannot recreate the edition or its history", async () => fixture(async (data) => {
  const { draw } = await generation(data);
  const [assignment] = await db.select().from(s.assignments).where(eq(s.assignments.drawId, draw.id));
  let calls = 0;
  const result = await sendAdminNotifications({
    admin: data.admin, editionId: data.edition.id, mode: "pending", scope: "selected",
    assignmentIds: [assignment.id], idempotencyKey: crypto.randomUUID()
  }, {
    email: async () => {
      calls++;
      await deleteOwnedEdition(data.admin.id, data.edition.id, true);
      return { ok: true, providerMessageId: crypto.randomUUID() };
    },
    whatsapp: async () => { throw new Error("Unexpected WhatsApp send"); }
  });
  assert.equal(calls, 1);
  assert.equal(result.allCovered, false);
  assert.deepEqual(await db.select().from(s.drawEditions).where(eq(s.drawEditions.id, data.edition.id)), []);
  assert.deepEqual(await db.select().from(s.notificationLogs).where(eq(s.notificationLogs.assignmentId, assignment.id)), []);
}));

test("public roles cannot read protected application tables", async () => {
  for (const role of ["anon", "authenticated"]) {
    await assert.rejects(db.transaction(async (tx) => {
      await tx.execute(sql.raw(`set local role ${role}`));
      await tx.select().from(s.assignments).limit(1);
    }), (error: unknown) => Boolean(error && typeof error === "object" && "cause" in error && (error.cause as { code?: string })?.code === "42501"));
  }
});

test("family batches preserve unchanged rows and synchronize baby roles", async () => fixture(async (data) => {
  const state = await getAdminAppState(data.admin.id);
  const draft = {
    revision: state.revision!, confirmedParticipantDeletionIds: [], confirmedIslandDeletionIds: [],
    islands: state.islands.map((i) => ({ clientId: i.id, id: i.id, name: i.name, color: i.color ?? "#d6a84f" })),
    participants: state.participants.map((p) => ({ clientId: p.id, id: p.id as string | null, familyIslandClientId: p.familyIslandId, name: p.name, email: p.email ?? "", phone: p.phone ?? "", preferredChannel: p.preferredChannel === "manual" ? null : p.preferredChannel, isBaby: p.isBaby, sortOrder: p.sortOrder }))
  };
  const saved = await saveOwnedFamilyDraft(data.admin.id, data.family.id, draft);
  await saveOwnedFamilyDraft(data.admin.id, data.family.id, { ...draft, revision: saved.revision });
  const unchanged = await db.select().from(s.participants).where(eq(s.participants.familyId, data.family.id));
  for (const person of unchanged) assert.equal(person.updatedAt.getTime(), data.people.find((p) => p.id === person.id)!.updatedAt.getTime());
  const changed = { ...draft, revision: saved.revision, participants: draft.participants.map((p, index) => index === 0 ? { ...p, isBaby: true, email: "", preferredChannel: null } : p) };
  changed.participants.push({ ...changed.participants[0], clientId: "new-baby", id: null, name: "New baby", sortOrder: 1 });
  const result = await saveOwnedFamilyDraft(data.admin.id, data.family.id, changed);
  const baby = result.islands.flatMap((i) => i.participants).find((p) => p.name === "New baby")!;
  assert.ok(baby.id);
  const configs = await db.select().from(s.editionParticipants).where(eq(s.editionParticipants.editionId, data.edition.id));
  const newConfig = configs.find((c) => c.participantId === baby.id)!;
  assert.equal(newConfig.enabled, false);
  assert.equal(newConfig.canGive, false);
  const changedConfig = configs.find((c) => c.participantId === changed.participants[0].id)!;
  assert.equal(changedConfig.isBaby, true);
  assert.equal(changedConfig.preferredChannel, null);
}));

test("delivery summaries use the latest attempt rather than any historical success", async () => fixture(async (data) => {
  const { draw } = await generation(data);
  const assignments = await db.select().from(s.assignments).where(eq(s.assignments.drawId, draw.id));
  await db.insert(s.notificationLogs).values(assignments.map((a) => ({ assignmentId: a.id, channel: "email" as const, recipient: "test@example.invalid", status: "sent" as const, createdAt: new Date(0) })));
  await db.insert(s.notificationLogs).values({ assignmentId: assignments[0].id, channel: "email", recipient: "test@example.invalid", status: "failed" });
  const { getEditionAppState } = await import("../../src/actions/editionData");
  const state = await getEditionAppState(data.admin.id, data.edition.id, "deliveries");
  assert.equal(state.deliveries.find((d) => d.id === assignments[0].id)!.emailStatus, "failed");
  assert.deepEqual(state.participants, []);
  const result = await sendAdminNotifications({ admin: data.admin, editionId: data.edition.id, mode: "pending", scope: "all", idempotencyKey: crypto.randomUUID() }, {
    email: async () => { throw new Error("Unexpected send"); }, whatsapp: async () => { throw new Error("Unexpected send"); }
  });
  assert.equal(result.sent, 0);
  assert.equal(result.allCovered, false);
  const configuration = await getEditionAppState(data.admin.id, data.edition.id);
  assert.equal(configuration.exposure.notifications, assignments.length + 1);
}));

test("deletion impact counts attempts once across editions and notification histories", async () => fixture(async (data) => {
  const first = await generation(data);
  await revokeEditionDraw({ adminId: data.admin.id, editionId: data.edition.id, drawId: first.draw.id, confirmation: "ANULAR REPARTO" });
  await generation(data);
  const other = await createOwnedEdition(data.admin.id, { familyId: data.family.id, name: "Otra edición" });
  await generateEditionDraw({ editionId: other.id, generatedByAdminId: data.admin.id });
  const attempts = await db.select({ id: s.draws.id }).from(s.draws).innerJoin(s.drawEditions, eq(s.draws.editionId, s.drawEditions.id)).where(eq(s.drawEditions.familyId, data.family.id));
  const allAssignments = (await Promise.all(attempts.map((d) => db.select().from(s.assignments).where(eq(s.assignments.drawId, d.id))))).flat();
  await db.insert(s.notificationLogs).values(allAssignments.flatMap((a) => [1, 2].map(() => ({ assignmentId: a.id, channel: "email" as const, recipient: "test@example.invalid", status: "sent" as const }))));
  await db.update(s.assignments).set({ openedAt: new Date() }).where(eq(s.assignments.id, allAssignments[0].id));
  const { getDeletionImpact } = await import("../../src/db/queries/deletionImpact");
  assert.deepEqual(await getDeletionImpact(data.people.slice(0, 2).map((p) => p.id)), { editions: 2, draws: 3, assignments: 9, notifications: 18, opened: 1 });
}));

test("delivery cursors are bounded and cannot resume a replaced draw", async () => fixture(async (data) => {
  const { draw } = await generation(data);
  const snapshots = await db.select().from(s.drawParticipants).where(eq(s.drawParticipants.drawId, draw.id));
  await db.update(s.drawParticipants).set({ preferredChannel: "both", phone: "+34000000000" }).where(eq(s.drawParticipants.drawId, draw.id));
  process.env.KAPSO_TEST_RECIPIENT_PHONE = "+34000000000";
  let calls = 0;
  const transports = { email: async () => ({ ok: true, providerMessageId: `email-${++calls}` }), whatsapp: async () => ({ ok: true as const, providerMessageId: `whatsapp-${++calls}` }) };
  const input = { admin: data.admin, editionId: data.edition.id, scope: "all" as const, mode: "pending" as const, idempotencyKey: crypto.randomUUID() };
  const first = await sendAdminNotifications(input, transports);
  assert.equal(calls, 4);
  assert.equal(first.nextCursor, 4);
  const second = await sendAdminNotifications({ ...input, cursor: first.nextCursor!, drawId: first.drawId }, transports);
  assert.equal(calls, snapshots.length * 2);
  assert.equal(second.nextCursor, null);
  await revokeEditionDraw({ adminId: data.admin.id, editionId: data.edition.id, drawId: draw.id, confirmation: "ANULAR REPARTO" });
  await generation(data);
  await assert.rejects(sendAdminNotifications({ ...input, drawId: draw.id, cursor: 4 }, transports), { code: "DRAW_CHANGED" });
  delete process.env.KAPSO_TEST_RECIPIENT_PHONE;
}));

test("provider rate limits preserve the cursor and resume the same attempts", async () => fixture(async (data) => {
  const { draw } = await generation(data);
  const { NotificationRateLimitError } = await import("../../src/services/notifications/retry");
  let limited = true;
  const transports = {
    email: async () => { if (limited) throw new NotificationRateLimitError("1"); return { ok: true, providerMessageId: crypto.randomUUID() }; },
    whatsapp: async () => { throw new Error("Unexpected send"); }
  };
  const input = { admin: data.admin, editionId: data.edition.id, scope: "all" as const, mode: "pending" as const, idempotencyKey: crypto.randomUUID() };
  const first = await sendAdminNotifications(input, transports);
  assert.equal(first.nextCursor, 0);
  assert.equal(first.retryAfterSeconds, 1);
  await db.update(s.notificationLogs).set({ error: `rate_limited:${Date.now() - 1}` }).where(eq(s.notificationLogs.status, "pending"));
  limited = false;
  const resumed = await sendAdminNotifications({ ...input, cursor: 0, drawId: draw.id }, transports);
  assert.equal(resumed.sent, data.people.length);
  assert.equal(resumed.nextCursor, null);
}));

test("uncertain SMTP attempts stay pending until an explicit new selected resend", async () => fixture(async data => {
  const { getEditionAppState } = await import("../../src/actions/editionData");
  const { draw } = await generation(data);
  const [assignment] = await db.select().from(s.assignments).where(eq(s.assignments.drawId, draw.id));
  let calls = 0;
  let uncertain = true;
  const transports = {
    email: async () => { calls++; if (uncertain) throw new Error("Synthetic SMTP timeout"); return { ok: true, providerMessageId: crypto.randomUUID() }; },
    whatsapp: async () => { throw new Error("Unexpected WhatsApp send"); }
  };
  const input = { admin: data.admin, editionId: data.edition.id, scope: "selected" as const, assignmentIds: [assignment.id], mode: "pending" as const, idempotencyKey: crypto.randomUUID() };
  assert.equal((await sendAdminNotifications(input, transports)).unknown, 1);
  assert.equal(calls, 1);
  await db.update(s.notificationLogs).set({ createdAt: new Date(Date.now() - 120_000) }).where(eq(s.notificationLogs.assignmentId, assignment.id));
  const state = await getEditionAppState(data.admin.id, data.edition.id, "deliveries");
  assert.equal(state.deliveries.find(delivery => delivery.id === assignment.id)?.emailStatus, "unknown");
  for (const mode of ["pending", "failed"] as const) {
    assert.equal((await sendAdminNotifications({ ...input, mode, idempotencyKey: crypto.randomUUID() }, transports)).skipped, 1);
  }
  assert.equal((await sendAdminNotifications({ ...input, mode: "force" }, transports)).skipped, 1);
  assert.equal(calls, 1);
  uncertain = false;
  assert.equal((await sendAdminNotifications({ ...input, mode: "force", idempotencyKey: crypto.randomUUID() }, transports)).sent, 1);
  assert.equal(calls, 2);
  assert.equal((await db.select().from(s.notificationLogs).where(eq(s.notificationLogs.assignmentId, assignment.id))).length, 2);
}));

test("production delivery targets family snapshots independently of edition names", async () => fixture(async data => {
  const original = process.env.APP_ENV;
  const originalVercel = process.env.VERCEL_ENV;
  const targets: string[] = [];
  const transports = {
    email: async (message: { to: string }) => { targets.push(message.to); return { ok: true, providerMessageId: crypto.randomUUID() }; },
    whatsapp: async () => { throw new Error("Unexpected WhatsApp send"); }
  };
  try {
    process.env.APP_ENV = "production";
    delete process.env.VERCEL_ENV;
    await generation(data);
    const input = { admin: data.admin, editionId: data.edition.id, mode: "pending" as const, scope: "all" as const, idempotencyKey: crypto.randomUUID() };
    await sendAdminNotifications(input, transports);
    assert.deepEqual(targets.sort(), data.people.map(person => person.email).sort());
    const anotherEdition = await createOwnedEdition(data.admin.id, { familyId: data.family.id, name: "Edición adicional" });
    await generateEditionDraw({ editionId: anotherEdition.id, generatedByAdminId: data.admin.id });
    targets.length = 0;
    await sendAdminNotifications({ ...input, editionId: anotherEdition.id, idempotencyKey: crypto.randomUUID() }, transports);
    assert.deepEqual(targets.sort(), data.people.map(person => person.email).sort());
  } finally {
    if (original === undefined) delete process.env.APP_ENV; else process.env.APP_ENV = original;
    if (originalVercel === undefined) delete process.env.VERCEL_ENV; else process.env.VERCEL_ENV = originalVercel;
  }
}));

test("non-production WhatsApp delivery redirects to the configured safe number instead of snapshot phones", async () => fixture(async data => {
  const { draw } = await generation(data);
  const snapshotPhones = ["+12025550101", "+12025550102", "+12025550103"];
  await db.update(s.drawParticipants).set({ preferredChannel: "whatsapp" })
    .where(eq(s.drawParticipants.drawId, draw.id));
  for (const [index, phone] of snapshotPhones.entries()) {
    const [snapshot] = await db.select({ id: s.drawParticipants.id }).from(s.drawParticipants)
      .where(and(eq(s.drawParticipants.drawId, draw.id), eq(s.drawParticipants.sourceParticipantId, data.people[index].id)));
    await db.update(s.drawParticipants).set({ phone }).where(eq(s.drawParticipants.id, snapshot.id));
  }

  const original = {
    appEnv: process.env.APP_ENV,
    vercelEnv: process.env.VERCEL_ENV,
    safePhone: process.env.KAPSO_TEST_RECIPIENT_PHONE
  };
  const safePhone = "+12025550999";
  const recipients: string[] = [];
  try {
    process.env.APP_ENV = "test";
    delete process.env.VERCEL_ENV;
    process.env.KAPSO_TEST_RECIPIENT_PHONE = safePhone;
    const result = await sendAdminNotifications({
      admin: data.admin, editionId: data.edition.id, mode: "pending", scope: "all", idempotencyKey: crypto.randomUUID()
    }, {
      email: async () => { throw new Error("Unexpected email send"); },
      whatsapp: async ({ phone }) => { recipients.push(phone); return { ok: true, providerMessageId: crypto.randomUUID() }; }
    });
    assert.equal(result.sent, data.people.length);
    assert.equal(recipients.length, data.people.length);
    assert.deepEqual(recipients, snapshotPhones.map(() => safePhone));
  } finally {
    if (original.appEnv === undefined) delete process.env.APP_ENV; else process.env.APP_ENV = original.appEnv;
    if (original.vercelEnv === undefined) delete process.env.VERCEL_ENV; else process.env.VERCEL_ENV = original.vercelEnv;
    if (original.safePhone === undefined) delete process.env.KAPSO_TEST_RECIPIENT_PHONE;
    else process.env.KAPSO_TEST_RECIPIENT_PHONE = original.safePhone;
  }
}));

test("Production WhatsApp delivery uses draw snapshot phones even when a safe number is configured", async () => fixture(async data => {
  const { draw } = await generation(data);
  const snapshotPhones = ["+12025550201", "+12025550202", "+12025550203"];
  await db.update(s.drawParticipants).set({ preferredChannel: "whatsapp" })
    .where(eq(s.drawParticipants.drawId, draw.id));
  for (const [index, phone] of snapshotPhones.entries()) {
    const [snapshot] = await db.select({ id: s.drawParticipants.id }).from(s.drawParticipants)
      .where(and(eq(s.drawParticipants.drawId, draw.id), eq(s.drawParticipants.sourceParticipantId, data.people[index].id)));
    await db.update(s.drawParticipants).set({ phone }).where(eq(s.drawParticipants.id, snapshot.id));
  }

  const original = {
    appEnv: process.env.APP_ENV,
    vercelEnv: process.env.VERCEL_ENV,
    safePhone: process.env.KAPSO_TEST_RECIPIENT_PHONE
  };
  const safePhone = "+12025550998";
  const recipients: string[] = [];
  try {
    process.env.APP_ENV = "production";
    delete process.env.VERCEL_ENV;
    process.env.KAPSO_TEST_RECIPIENT_PHONE = safePhone;
    const result = await sendAdminNotifications({
      admin: data.admin, editionId: data.edition.id, mode: "pending", scope: "all", idempotencyKey: crypto.randomUUID()
    }, {
      email: async () => { throw new Error("Unexpected email send"); },
      whatsapp: async ({ phone }) => { recipients.push(phone); return { ok: true, providerMessageId: crypto.randomUUID() }; }
    });
    assert.equal(result.sent, data.people.length);
    assert.deepEqual(recipients.sort(), snapshotPhones.slice().sort());
    assert.ok(!recipients.includes(safePhone));
  } finally {
    if (original.appEnv === undefined) delete process.env.APP_ENV; else process.env.APP_ENV = original.appEnv;
    if (original.vercelEnv === undefined) delete process.env.VERCEL_ENV; else process.env.VERCEL_ENV = original.vercelEnv;
    if (original.safePhone === undefined) delete process.env.KAPSO_TEST_RECIPIENT_PHONE;
    else process.env.KAPSO_TEST_RECIPIENT_PHONE = original.safePhone;
  }
}));

test("concurrent edition creates list deterministically by creation time then ID", async () => fixture(async data => {
  const created = await Promise.all(["First", "Second", "Third"].map(name =>
    createOwnedEdition(data.admin.id, { familyId: data.family.id, name })
  ));
  assert.ok(created.every(edition => !("year" in edition) && !("kind" in edition)));
  const tiedAt = new Date("2026-01-02T03:04:05.000Z");
  await db.update(s.drawEditions).set({ createdAt: tiedAt }).where(eq(s.drawEditions.familyId, data.family.id));

  const listed = await listOwnedEditions(data.admin.id);
  const adminState = await getAdminAppState(data.admin.id);
  const expectedIds = [data.edition.id, ...created.map(({ id }) => id)].sort((left, right) => left === right ? 0 : left > right ? -1 : 1);
  assert.deepEqual(listed.map(({ edition }) => edition.id), expectedIds);
  assert.deepEqual(adminState.editions.map(({ id }) => id), expectedIds);
  assert.ok(listed.every(({ edition }) => !("year" in edition) && !("kind" in edition)));
}));

test("concurrent reveal opens mark the first opening exactly once", async () => fixture(async (data) => {
  const { draw } = await generation(data);
  const [assignment] = await db.select().from(s.assignments).where(eq(s.assignments.drawId, draw.id));
  const { openRevealAssignment, getRevealPreparation } = await import("../../src/db/queries/assignments");
  const preparation = await getRevealPreparation(assignment.revealTokenHash);
  assert.equal("receiverName" in preparation!, false);
  const opens = await Promise.all([openRevealAssignment(assignment.revealTokenHash), openRevealAssignment(assignment.revealTokenHash)]);
  assert.equal(opens.filter((r) => r?.firstOpen).length, 1);
  assert.equal(opens[0]!.receiverName, opens[1]!.receiverName);
}));

test("attempt counters survive deletion of the latest attempt", async () => fixture(async (data) => {
  const first = await generation(data);
  assert.equal(first.draw.attemptNumber, 1);
  await deleteOwnedParticipant(data.admin.id, data.people[0].id, "ELIMINAR PERSONA");
  const next = await generation(data);
  assert.equal(next.draw.attemptNumber, 2);
}));

test("logout clears SSR session cookies and the next request requires authentication", async (t) => {
  const logged: Array<Record<string, unknown>> = [];
  t.mock.method(console, "log", (line: unknown) => logged.push(JSON.parse(String(line))));
  const userId = crypto.randomUUID();
  const sdkFetch = t.mock.method(globalThis, "fetch", async (input: Parameters<typeof fetch>[0]) => {
    if (String(input).endsWith("/auth/v1/user")) return Response.json({ id: userId, aud: "authenticated", email: "synthetic@example.invalid" });
    assert.match(String(input), /^https:\/\/project\.example\.invalid\/auth\/v1\/logout/);
    return new Response(null, { status: 204 });
  });
  const token = `${Buffer.from('{"alg":"HS256","typ":"JWT"}').toString('base64url')}.${Buffer.from(JSON.stringify({ sub: userId, exp: Math.floor(Date.now() / 1000) + 3600 })).toString('base64url')}.${Buffer.alloc(32).toString("base64url")}`;
  const session = { access_token: token, refresh_token: "synthetic-refresh", expires_at: Math.floor(Date.now() / 1000) + 3600, expires_in: 3600, token_type: "bearer", user: { id: userId, aud: "authenticated", email: "synthetic@example.invalid" } };
  const cookie = `sb-project-auth-token=base64-${Buffer.from(JSON.stringify(session)).toString('base64url')}`;
  const writes: Array<{ name: string; value: string; options: { maxAge?: number } }> = [];
  const cookies = { set(name: string, value: string, options: { maxAge?: number }) { writes.push({ name, value, options }); } };
  const { createLogoutHandler } = await import("../../src/pages/api/auth/logout");
  const { traceRequest } = await import("../../src/lib/logger");
  const response = await traceRequest({ route: "/api/auth/logout", method: "POST" }, async () => await createLogoutHandler()({ cookies, request: new Request("https://app.example.invalid/api/auth/logout", { method: "POST", headers: { Cookie: cookie } }) } as unknown as Parameters<APIRoute>[0]) as Response);
  assert.equal(response.status, 303);
  assert.equal(sdkFetch.mock.calls.length, 2);
  assert.equal(logged.find((entry) => entry.event === "auth.logout_succeeded")?.authUserId, userId);
  assert.ok(writes.some((w) => w.name.startsWith("sb-project-auth-token") && w.value === "" && w.options.maxAge === 0));
  const { requireAdmin } = await import("../../src/lib/supabase/auth");
  const authorization = await requireAdmin({ cookies: cookies as never, request: new Request("https://app.example.invalid/") });
  assert.equal(authorization.status, 401);
});

test("concurrent distributed rate limits share one atomic request budget", async () => {
  const { checkRateLimit, rateLimitKey } = await import("../../src/services/security/rateLimit");
  const subject = crypto.randomUUID();
  try {
    const results = await Promise.all(Array.from({ length: 15 }, () => checkRateLimit("login", subject)));
    assert.equal(results.filter((r) => r.allowed).length, 10);
    const [row] = await db.select().from(s.requestRateLimits).where(eq(s.requestRateLimits.keyHash, rateLimitKey("login", subject)));
    assert.equal(row.attempts, 15);
    assert.ok(results.every((r) => r.retryAfter > 0 && r.retryAfter <= 60));
  } finally { await db.delete(s.requestRateLimits).where(eq(s.requestRateLimits.keyHash, rateLimitKey("login", subject))); }
});

test("audit events survive history deletion and exclude copied link contents", async () => fixture(async (data) => {
  const { draw } = await generation(data);
  const [assignment] = await db.select().from(s.assignments).where(eq(s.assignments.drawId, draw.id));
  const { prepareManualDelivery } = await import("../../src/actions/notifications");
  const { getDrawExposure } = await import("../../src/db/queries/notifications");
  await assert.rejects(prepareManualDelivery({ adminId: crypto.randomUUID(), assignmentId: assignment.id }), { code: "ASSIGNMENT_NOT_FOUND" });
  const result = await prepareManualDelivery({ adminId: data.admin.id, assignmentId: assignment.id });
  assert.equal((await getDrawExposure(draw.id)).manual, 1);
  await revokeEditionDraw({ adminId: data.admin.id, editionId: data.edition.id, drawId: draw.id, confirmation: "ANULAR REPARTO" });
  await deleteOwnedParticipant(data.admin.id, data.people[0].id, "ELIMINAR PERSONA");
  const events = await db.select().from(s.auditEvents).where(eq(s.auditEvents.drawId, draw.id));
  assert.deepEqual(events.map((e) => e.event).sort(), ["assignment.link_copied", "draw.generated", "draw.revoked"]);
  assert.equal(JSON.stringify(events).includes(result.revealUrl.split("#")[1]), false);
  await db.delete(s.auditEvents).where(eq(s.auditEvents.drawId, draw.id));
}));

test("signed email webhooks handle bounces, replays and out of order events", async () => fixture(async (data) => {
  const { createHmac } = await import("node:crypto");
  const { POST: webhook } = await import("../../src/pages/api/webhooks/resend");
  const { draw } = await generation(data);
  const [assignment] = await db.select().from(s.assignments).where(eq(s.assignments.drawId, draw.id));
  const providerId = crypto.randomUUID();
  await db.insert(s.notificationLogs).values({ assignmentId: assignment.id, channel: "email", recipient: "test@example.invalid", status: "sent", providerMessageId: providerId });
  const secret = Buffer.alloc(32, 2);
  process.env.RESEND_WEBHOOK_SECRET = `whsec_${secret.toString("base64")}`;
  const send = async (type: string, valid = true, age = 0, id = providerId) => {
    const payload = JSON.stringify({ type, data: { email_id: id } });
    const messageId = crypto.randomUUID();
    const timestamp = String(Math.floor(Date.now() / 1000) - age);
    const signature = createHmac("sha256", secret).update(`${messageId}.${timestamp}.${payload}`).digest("base64");
    return webhook({ request: new Request("https://app.example.invalid/api/webhooks/resend", { method: "POST", headers: { "svix-id": messageId, "svix-timestamp": timestamp, "svix-signature": `v1,${valid ? signature : "invalid"}` }, body: payload }) } as Parameters<APIRoute>[0]) as Promise<Response>;
  };
  try {
    assert.equal((await send("email.bounced", false)).status, 401);
    assert.equal((await send("email.bounced", true, 3600)).status, 401);
    assert.equal((await send("email.delivered", true, 0, crypto.randomUUID())).status, 503);
    for (const type of ["email.delivered", "email.bounced", "email.bounced", "email.sent", "email.delivered"]) assert.equal((await send(type)).status, 200);
    const [log] = await db.select().from(s.notificationLogs).where(eq(s.notificationLogs.providerMessageId, providerId));
    assert.equal(log.status, "failed");
    assert.equal(log.error, "email_bounced");
    assert.equal(await updateNotificationLog(log.id, { status: "sent", error: null }), undefined);
    assert.equal(await claimNotificationAttempt({ assignmentId: assignment.id, channel: "email", recipient: log.recipient, mode: "force", idempotencyKey: crypto.randomUUID() }), null);
  } finally { delete process.env.RESEND_WEBHOOK_SECRET; }
}));

test("edition rules are owned, atomic, enforced and preserve internal counters", async () => fixture(async (data) => {
  const { updateEditionRules } = await import("../../src/actions/editionRules");
  const input = { noSameIsland: false, exclusions: [{ fromParticipantId: data.people[0].id, toParticipantId: data.people[1].id }] };
  await assert.rejects(updateEditionRules(crypto.randomUUID(), data.edition.id, input), { code: "EDITION_NOT_FOUND" });
  await assert.rejects(updateEditionRules(data.admin.id, data.edition.id, { ...input, exclusions: [...input.exclusions, ...input.exclusions] }), { name: "ZodError" });
  await assert.rejects(updateEditionRules(data.admin.id, data.edition.id, { ...input, exclusions: [{ fromParticipantId: data.people[0].id, toParticipantId: data.people[0].id }] }), { name: "ZodError" });
  await updateEditionRules(data.admin.id, data.edition.id, input);
  await assert.rejects(updateEditionRules(data.admin.id, data.edition.id, { ...input, exclusions: [...input.exclusions, { fromParticipantId: data.people[0].id, toParticipantId: crypto.randomUUID() }] }), { code: "INVALID_EXCLUSION" });
  const rows = await db.select().from(s.exclusionRules).where(eq(s.exclusionRules.editionId, data.edition.id));
  assert.equal(rows.length, 1);
  const first = await generation(data);
  const pairs = await db.select({ giver: s.drawParticipants.sourceParticipantId, receiverId: s.assignments.receiverId }).from(s.assignments).innerJoin(s.drawParticipants, eq(s.assignments.giverId, s.drawParticipants.id)).where(eq(s.assignments.drawId, first.draw.id));
  const snapshots = await db.select().from(s.drawParticipants).where(eq(s.drawParticipants.drawId, first.draw.id));
  const pair = pairs.find((p) => p.giver === data.people[0].id)!;
  assert.notEqual(snapshots.find((p) => p.id === pair.receiverId)!.sourceParticipantId, data.people[1].id);
  await assert.rejects(updateEditionRules(data.admin.id, data.edition.id, input), { code: "EDITION_LOCKED" });
  await revokeEditionDraw({ adminId: data.admin.id, editionId: data.edition.id, drawId: first.draw.id, confirmation: "ANULAR REPARTO" });
  await updateEditionRules(data.admin.id, data.edition.id, { noSameIsland: true, exclusions: [] });
  const next = await generation(data);
  assert.equal(next.draw.attemptNumber, 2);
}));

test("legacy census mutations serialize positions and reject unregistered identities", async () => fixture(async (data) => {
  const { createOwnedParticipant, updateOwnedParticipant, updateOwnedIsland } = await import("../../src/actions/adminData");
  const created = await Promise.all(["First", "Second"].map((name) => createOwnedParticipant(data.admin.id, { familyId: data.family.id, familyIslandId: data.islands[0].id, name, isBaby: false })));
  assert.deepEqual(created.map((p) => p.sortOrder).sort(), [1, 2]);
  await assert.rejects(updateOwnedParticipant(crypto.randomUUID(), created[0].id, { name: "Foreign" }), { code: "FAMILY_NOT_FOUND" });
  await assert.rejects(updateOwnedIsland(crypto.randomUUID(), data.islands[0].id, { name: "Foreign" }), { code: "FAMILY_NOT_FOUND" });
  const updated = await updateOwnedParticipant(data.admin.id, created[0].id, { isBaby: true });
  assert.equal(updated.email, null);
  const [config] = await db.select().from(s.editionParticipants).where(eq(s.editionParticipants.participantId, updated.id));
  assert.equal(config.canGive, false);
}));

test("non-production deliveries require explicit safe recipients for all editions", async () => fixture(async (data) => {
  const { draw } = await generation(data);
  const targets: string[] = [];
  const transports = { email: async (input: { to: string }) => { targets.push(input.to); return { ok: true, providerMessageId: crypto.randomUUID() }; }, whatsapp: async () => { throw new Error("Unexpected send"); } };
  const input = { admin: data.admin, editionId: data.edition.id, scope: "all" as const, mode: "pending" as const, idempotencyKey: crypto.randomUUID() };
  const safe = process.env.NOTIFICATION_TEST_EMAIL;
  delete process.env.NOTIFICATION_TEST_EMAIL;
  try {
    await assert.rejects(sendAdminNotifications(input, transports), { code: "TEST_EMAIL_REQUIRED" });
    process.env.NOTIFICATION_TEST_EMAIL = "safe@example.invalid";
    await sendAdminNotifications(input, transports);
    assert.equal(targets.length, data.people.length);
    assert.ok(targets.every((target) => target === "safe@example.invalid"));
    assert.equal(draw.status, "locked");
  } finally {
    if (safe === undefined) delete process.env.NOTIFICATION_TEST_EMAIL;
    else process.env.NOTIFICATION_TEST_EMAIL = safe;
  }
}));

test("non-production WhatsApp delivery fails closed without its configured safe recipient", async () => fixture(async data => {
  const { draw } = await generation(data);
  await db.update(s.drawParticipants).set({ preferredChannel: "whatsapp", phone: "+12025550123" }).where(eq(s.drawParticipants.drawId, draw.id));
  const previous = process.env.KAPSO_TEST_RECIPIENT_PHONE;
  delete process.env.KAPSO_TEST_RECIPIENT_PHONE;
  try {
    await assert.rejects(sendAdminNotifications({
      admin: data.admin, editionId: data.edition.id, mode: "pending", scope: "all", idempotencyKey: crypto.randomUUID()
    }, {
      email: async () => { throw new Error("Unexpected email send"); },
      whatsapp: async () => ({ ok: true, providerMessageId: crypto.randomUUID() })
    }), { code: "WHATSAPP_TEST_CONTACT_MISSING" });
  } finally {
    if (previous === undefined) delete process.env.KAPSO_TEST_RECIPIENT_PHONE;
    else process.env.KAPSO_TEST_RECIPIENT_PHONE = previous;
  }
}));

test("notification traces retain actor and batch context across real reservations and uncertain outcomes", async (t) => fixture(async (data) => {
  const entries: Array<Record<string, any>> = [];
  for (const method of ["log", "warn", "error"] as const) t.mock.method(console, method, (line: unknown) => entries.push(JSON.parse(String(line))));
  const { traceRequest, setLogActor } = await import("../../src/lib/logger");
  const batchId = crypto.randomUUID();
  const authUserId = crypto.randomUUID();
  let calls = 0;
  let sentDrawId = "";
  const response = await traceRequest({ route: "/api/admin/editions/[id]/notifications/send", method: "POST" }, async () => {
    setLogActor({ actorType: "admin", adminId: data.admin.id, authUserId });
    const { draw } = await generation(data);
    sentDrawId = draw.id;
    const result = await sendAdminNotifications({ admin: data.admin, editionId: data.edition.id, mode: "pending", scope: "all", idempotencyKey: batchId }, {
      email: async () => {
        calls++;
        if (calls === 1) return { ok: true, providerMessageId: crypto.randomUUID() };
        if (calls === 2) return { ok: false, error: "private contact payload" };
        throw Object.assign(new Error("private token payload"), { code: "ECONNRESET" });
      },
      whatsapp: async () => { throw new Error("Unexpected WhatsApp call"); }
    });
    assert.equal(result.sent, 1);
    assert.equal(result.failed, 1);
    assert.equal(result.unknown, 1);
    return Response.json(result);
  });
  assert.equal(response.status, 200);
  const deliveries = entries.filter((entry) => entry.event === "notification.delivery.started");
  assert.equal(deliveries.length, 3);
  assert.equal(new Set(deliveries.map((entry) => entry.operationId)).size, 3);
  for (const entry of entries.filter((entry) => entry.batchId)) {
    assert.equal(entry.batchId, batchId);
    assert.equal(entry.adminId, data.admin.id);
    assert.equal(entry.authUserId, authUserId);
    assert.equal(entry.requestId, response.headers.get("X-Request-Id"));
  }
  assert.ok(entries.some((entry) => entry.event === "notification.attempt" && entry.reason === "claimed" && entry.notificationId));
  assert.ok(entries.some((entry) => entry.event === "notification.job" && entry.result === "unknown"));
  const generated = entries.find((entry) => entry.event === "draw.generation.succeeded");
  assert.equal(generated?.drawId, sentDrawId);
  assert.equal(generated?.actorType, "admin");
  const serialized = JSON.stringify(entries);
  assert.doesNotMatch(serialized, /private contact|private token|person\d@example\.invalid|Person [0-9]|reveal_token/);
  const [assignment] = await db.select().from(s.assignments).where(eq(s.assignments.drawId, sentDrawId));
  assert.equal(serialized.includes(decryptRevealToken(assignment.revealTokenCiphertext!)), false);
}));

test("signed WhatsApp callbacks log verified actors, applied transitions and ignored replays", async (t) => fixture(async (data) => {
  const entries: Array<Record<string, any>> = [];
  for (const method of ["log", "warn", "error"] as const) t.mock.method(console, method, (line: unknown) => entries.push(JSON.parse(String(line))));
  const { traceRequest } = await import("../../src/lib/logger");
  const { createHmac } = await import("node:crypto");
  const { POST: webhook } = await import("../../src/pages/api/webhooks/kapso");
  const { draw } = await generation(data);
  const [assignment] = await db.select().from(s.assignments).where(eq(s.assignments.drawId, draw.id));
  const messageId = `wamid.${crypto.randomUUID()}`;
  const [notification] = await db.insert(s.notificationLogs).values({ assignmentId: assignment.id, channel: "whatsapp", recipient: "+34000000000", status: "sent", providerMessageId: messageId }).returning();
  const previous = process.env.KAPSO_WEBHOOK_SECRET;
  process.env.KAPSO_WEBHOOK_SECRET = "synthetic-webhook-secret";
  const send = (status: string, valid = true, id = messageId) => {
    const body = JSON.stringify({ message: { id, kapso: { status } }, privateField: "private contact payload" });
    const signature = createHmac("sha256", process.env.KAPSO_WEBHOOK_SECRET!).update(body).digest("hex");
    return traceRequest({ route: "/api/webhooks/kapso", method: "POST" }, async () => await webhook({ request: new Request("https://app.example.invalid/api/webhooks/kapso", { method: "POST", headers: { "x-webhook-signature": valid ? signature : "invalid" }, body }) } as Parameters<APIRoute>[0]) as Response);
  };
  try {
    const rejected = await send("read", false);
    assert.equal(rejected.status, 401);
    assert.notEqual(entries.find((entry) => entry.event === "kapso.webhook_rejected")?.actorType, "provider");
    for (const status of ["read", "read", "sent"]) assert.equal((await send(status)).status, 200);
    const updates = entries.filter((entry) => entry.event === "kapso.delivery_updated");
    assert.deepEqual(updates.map((entry) => entry.result), ["applied", "ignored", "ignored"]);
    for (const entry of updates) {
      assert.equal(entry.actorType, "provider");
      assert.equal(entry.provider, "kapso");
      assert.equal(entry.notificationId, notification.id);
      assert.equal(entry.assignmentId, assignment.id);
      assert.equal(entry.nextStatus, "read");
    }
    assert.equal((await send("sent", true, `wamid.${crypto.randomUUID()}`)).status, 503);
    assert.ok(entries.some((entry) => entry.reason === "message_unknown" && entry.result === "retry"));
    assert.doesNotMatch(JSON.stringify(entries), /private contact|34000000000|synthetic-webhook-secret/);
  } finally { if (previous === undefined) delete process.env.KAPSO_WEBHOOK_SECRET; else process.env.KAPSO_WEBHOOK_SECRET = previous; }
}));

test("logout still clears cookies while identity enrichment remains pending", async (t) => {
  const entries: Array<Record<string, unknown>> = [];
  for (const method of ["log", "warn", "error"] as const) t.mock.method(console, method, (line: unknown) => entries.push(JSON.parse(String(line))));
  const calls: string[] = [];
  t.mock.method(globalThis, "fetch", async (input: Parameters<typeof fetch>[0], options?: RequestInit) => {
    const url = String(input);
    calls.push(url);
    if (url.endsWith("/auth/v1/user")) {
      assert.ok(options?.signal);
      return new Promise<Response>(() => {});
    }
    assert.match(url, /\/auth\/v1\/logout/);
    return new Response(null, { status: 204 });
  });
  const accessToken = `${Buffer.from('{"alg":"HS256","typ":"JWT"}').toString('base64url')}.${Buffer.from(JSON.stringify({ exp: Math.floor(Date.now() / 1000) + 3600 })).toString('base64url')}.${Buffer.alloc(32).toString("base64url")}`;
  const session = { access_token: accessToken, refresh_token: "synthetic-refresh", expires_at: Math.floor(Date.now() / 1000) + 3600, expires_in: 3600, token_type: "bearer", user: { id: crypto.randomUUID(), aud: "authenticated" } };
  const cookie = `sb-project-auth-token=base64-${Buffer.from(JSON.stringify(session)).toString('base64url')}`;
  const writes: string[] = [];
  const cookies = { set(name: string, value: string) { if (value === "") writes.push(name); } };
  const { traceRequest } = await import("../../src/lib/logger");
  const { createLogoutHandler } = await import("../../src/pages/api/auth/logout");
  const response = await traceRequest({ route: "/api/auth/logout", method: "POST" }, async () => await createLogoutHandler()({ cookies, request: new Request("https://app.example.invalid/api/auth/logout", { method: "POST", headers: { Cookie: cookie } }) } as unknown as Parameters<APIRoute>[0]) as Response);
  assert.equal(response.status, 303);
  assert.equal(calls.length, 2);
  assert.ok(writes.includes("sb-project-auth-token"));
  assert.ok(entries.some((entry) => entry.event === "auth.identity_unavailable"));
  assert.equal(entries.find((entry) => entry.event === "auth.logout_succeeded")?.authUserId, undefined);
});

test("read views keep bounded business query counts and preserve authorization", async () => fixture(async data => {
  const previous = db.$client.options.debug;
  let queries = 0;
  db.$client.options.debug = () => { queries++; };
  async function counted<T>(count: number, work: () => Promise<T>) {
    queries = 0;
    const value = await work();
    assert.equal(queries, count);
    return value;
  }
  try {
    const history = await counted(1, () => getAdminAppState(data.admin.id, { census: false }));
    assert.equal(history.editions[0].id, data.edition.id);
    const census = await counted(1, () => getAdminAppState(data.admin.id, { editions: false }));
    assert.equal(census.participants.length, 3);
    const configuration = await counted(1, () => getEditionAppState(data.admin.id, data.edition.id));
    assert.equal(configuration.participants.length, 3);
    const drawPage = await counted(1, () => getEditionDrawPage(data.admin.id, data.edition.id));
    assert.equal(drawPage.participantCount, 3);
    assert.equal(drawPage.currentDraw, null);
    assert.deepEqual((await counted(1, () => getEditionAppState(data.admin.id, data.edition.id, "deliveries"))).deliveries, []);
    const impact = await counted(1, () => getParticipantDeletionImpact(data.admin.id, data.people[0].id));
    assert.equal(impact.editions, 1);
    assert.equal(impact.draws, 0);
    const islandImpact = await counted(1, () => getIslandDeletionImpact(data.admin.id, data.islands[0].id));
    assert.equal(islandImpact.participants, 1);
    assert.equal(islandImpact.draws, 0);
    await generation(data);
    const active = await counted(1, () => getEditionDrawPage(data.admin.id, data.edition.id));
    assert.ok(active.currentDraw?.id);
    assert.equal(active.participantCount, 0);
    assert.equal((await counted(2, () => getEditionAppState(data.admin.id, data.edition.id, "deliveries"))).deliveries.length, 3);
    assert.ok((await counted(2, () => getEditionAppState(data.admin.id, data.edition.id))).currentDraw);
    const exposed = await counted(1, () => getIslandDeletionImpact(data.admin.id, data.islands[0].id));
    assert.equal(exposed.assignments, 3);
    const unknown = crypto.randomUUID();
    assert.equal((await getAdminAppState(unknown, { census: false })).family, null);
    assert.equal((await getAdminAppState(unknown, { editions: false })).family, null);
    await assert.rejects(getEditionDrawPage(unknown, data.edition.id), { code: "EDITION_NOT_FOUND" });
    await assert.rejects(getIslandDeletionImpact(unknown, data.islands[0].id), { code: "ISLAND_NOT_FOUND" });
  } finally { db.$client.options.debug = previous; }
}));

test("insert-select edition defaults match the contact policy across channel combinations", async () => fixture(async data => {
  const values = (["email", "whatsapp", "both", "manual", null] as const).flatMap(preferredChannel =>
    [null, "safe@example.invalid"].flatMap(email =>
      [null, "+34600000000", "invalid"].map(phone => ({
        familyId: data.family.id, familyIslandId: data.islands[0].id, name: "Synthetic contact", preferredChannel, email, phone
      }))
    )
  );
  const people = await db.insert(s.participants).values(values).returning();
  const edition = await createOwnedEdition(data.admin.id, { familyId: data.family.id, name: "Contact defaults" });
  const configs = await db.select().from(s.editionParticipants).where(eq(s.editionParticipants.editionId, edition.id));
  const channels = new Map(configs.map(config => [config.participantId, config.preferredChannel]));
  for (const person of people) assert.equal(channels.get(person.id), availableDeliveryChannel(person.preferredChannel, Boolean(person.email), participantPhoneIsValid(person.phone ?? "")));
}));

test("household moves preserve order and empty impact is complete", async () => fixture(async data => {
  const empty = await createOwnedIsland(data.admin.id, { familyId: data.family.id, name: "Empty" });
  const impact = await getIslandDeletionImpact(data.admin.id, empty.id);
  assert.deepEqual({ ...impact, island: undefined }, { island: undefined, participants: 0, editions: 0, draws: 0, assignments: 0, notifications: 0, opened: 0 });
  await deleteOwnedIsland(data.admin.id, data.islands[0].id, { strategy: "move", targetIslandId: data.islands[1].id });
  const moved = await db.select().from(s.participants).where(eq(s.participants.familyIslandId, data.islands[1].id)).orderBy(s.participants.sortOrder);
  assert.deepEqual(moved.map(person => person.id), [data.people[1].id, data.people[0].id]);
  assert.deepEqual(moved.map(person => person.sortOrder), [0, 1]);
}));
