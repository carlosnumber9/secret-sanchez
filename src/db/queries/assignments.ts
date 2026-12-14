import { registeredAdmin } from "@/db/admin-access";
import { observe } from "@/lib/logger";
import { alias } from "drizzle-orm/pg-core";
import { and, eq, ne, sql } from "drizzle-orm";
import { db } from "@/db/client";
import { assignments, drawEditions, drawParticipants, draws, notificationLogs } from "@/db/schema";
import { assignmentReceiverName } from "./assignment-receiver-name";

const receiverSnapshot = alias(drawParticipants, "receiver");
const openingAssignment = alias(assignments, "a");

export async function listAssignmentsForDraw(drawId: string) {
  return observe("db.assignments.list", { drawId }, async () => {
    return db
      .select({ assignment: assignments, giver: drawParticipants })
      .from(assignments)
      .innerJoin(drawParticipants, eq(assignments.giverId, drawParticipants.id))
      .where(eq(assignments.drawId, drawId));

  }, r => ({ rowCount: r.length }), { debug: true });
}

export async function getOwnedAssignment(assignmentId: string, adminId: string) {
  return observe("db.assignments.owned", { assignmentId }, async () => {
    const [row] = await db
      .select({
        assignment: { id: assignments.id, kind: assignments.kind, revealTokenCiphertext: assignments.revealTokenCiphertext },
        giver: { id: drawParticipants.id, sourceParticipantId: drawParticipants.sourceParticipantId },
        draw: { id: draws.id, status: draws.status },
        edition: { id: drawEditions.id }
      })
      .from(assignments)
      .innerJoin(draws, eq(assignments.drawId, draws.id))
      .innerJoin(drawEditions, eq(draws.editionId, drawEditions.id))
      .innerJoin(drawParticipants, eq(assignments.giverId, drawParticipants.id))
      .where(and(eq(assignments.id, assignmentId), registeredAdmin(adminId)))
      .limit(1);
    return row ?? null;

  }, undefined, { debug: true });
}

export async function listDeliveryAssignmentsForDraw(drawId: string) {
  return observe("db.assignments.deliveries", { drawId }, async () => {
    type LatestLog = Pick<typeof notificationLogs.$inferSelect, "status" | "error"> | null;
    const latestLog = (channel: "email" | "whatsapp") => sql<LatestLog>`(
      select json_build_object('status', n.status, 'error', n.error) from notification_logs n
      where n.assignment_id = ${assignments.id} and n.channel = ${channel}
      order by n.created_at desc, n.id desc limit 1
    )`;
    return db.select({
      assignment: { id: assignments.id, kind: assignments.kind, openedAt: assignments.openedAt, revealTokenCiphertext: sql<boolean>`${assignments.revealTokenCiphertext} is not null` },
      giver: { id: drawParticipants.sourceParticipantId, name: drawParticipants.name, email: drawParticipants.email, phone: drawParticipants.phone, preferredChannel: drawParticipants.preferredChannel },
      receiverName: assignmentReceiverName(assignments, receiverSnapshot.name),
      emailLog: latestLog("email"), whatsappLog: latestLog("whatsapp")
    }).from(assignments)
      .innerJoin(drawParticipants, eq(assignments.giverId, drawParticipants.id))
      .innerJoin(receiverSnapshot, eq(assignments.receiverId, receiverSnapshot.id))
      .where(eq(assignments.drawId, drawId));

  }, r => ({ rowCount: r.length }), { debug: true });
}

export async function getRevealPreparation(tokenHash: string) {
  return observe("db.reveal.prepare", {}, async () => {
    const [row] = await db.select({
      assignmentId: assignments.id,
      giverName: drawParticipants.name,
      kind: assignments.kind,
      alreadyOpened: sql<boolean>`${assignments.openedAt} is not null`
    }).from(assignments)
      .innerJoin(drawParticipants, eq(assignments.giverId, drawParticipants.id))
      .innerJoin(draws, eq(assignments.drawId, draws.id))
      .where(and(eq(assignments.revealTokenHash, tokenHash), ne(draws.status, "revoked"))).limit(1);
    return row ?? null;

  }, undefined, { debug: true });
}

export async function openRevealAssignment(tokenHash: string) {
  return observe("db.reveal.open", {}, async () => {
    const [row] = await db.execute<{ id: string; receiverName: string; firstOpen: boolean }>(sql`
      with locked_draw as materialized (
        select d.id from draws d join assignments a on a.draw_id = d.id
        where a.reveal_token_hash = ${tokenHash} and d.status <> 'revoked'
        for share of d
      ), matched as materialized (
        select a.id, a.opened_at, ${assignmentReceiverName(openingAssignment, receiverSnapshot.name)} as receiver_name
        from assignments a join locked_draw d on a.draw_id = d.id
        join draw_participants receiver on receiver.id = a.receiver_id
        where a.reveal_token_hash = ${tokenHash}
        for update of a
      )
      update assignments a set opened_at = coalesce(a.opened_at, now())
      from matched m where a.id = m.id
      returning a.id, m.receiver_name as "receiverName", (m.opened_at is null) as "firstOpen"
    `);
    return row ?? null;

  }, undefined, { debug: true });
}
