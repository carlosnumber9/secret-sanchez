import { observe } from "@/lib/logger";
import { inArray, sql, type SQL } from "drizzle-orm";
import { db } from "@/db/client";
import { assignments, drawParticipants, editionParticipants, notificationLogs } from "@/db/schema";

type Impact = { editions: number; draws: number; assignments: number; notifications: number; opened: number };

export function deletionImpactProjection(condition: SQL) {
  return sql<Impact>`(
    with selected as (select id from participants where ${condition}),
    impacted as (select distinct draw_id from draw_participants where source_participant_id in (select id from selected)),
    affected as materialized (select id, opened_at from assignments where draw_id in (select draw_id from impacted))
    select json_build_object(
      'editions', (select count(distinct edition_id)::int from edition_participants where participant_id in (select id from selected)),
      'draws', (select count(*)::int from impacted),
      'assignments', (select count(*)::int from affected),
      'notifications', (select count(*)::int from notification_logs n join affected a on n.assignment_id = a.id),
      'opened', (select count(*)::int from affected where opened_at is not null)
    )
  )`;
}

export async function getDeletionImpact(participantIds: string[]): Promise<Impact> {
  return observe("db.deletion_impact", { participantCount: participantIds.length }, async () => {
    if (!participantIds.length) return { editions: 0, draws: 0, assignments: 0, notifications: 0, opened: 0 };
    const affected = db.selectDistinct({ drawId: drawParticipants.drawId }).from(drawParticipants)
      .where(inArray(drawParticipants.sourceParticipantId, participantIds));
    const [stats] = await db.execute<Impact>(sql`
      with impacted as (${affected})
      select
        (select count(distinct ${editionParticipants.editionId})::int from ${editionParticipants}
          where ${inArray(editionParticipants.participantId, participantIds)}) as editions,
        (select count(*)::int from impacted) as draws,
        (select count(*)::int from ${assignments} where ${assignments.drawId} in (select draw_id from impacted)) as assignments,
        (select count(*)::int from ${notificationLogs} join ${assignments} on ${notificationLogs.assignmentId} = ${assignments.id}
          where ${assignments.drawId} in (select draw_id from impacted)) as notifications,
        (select count(*)::int from ${assignments} where ${assignments.drawId} in (select draw_id from impacted) and ${assignments.openedAt} is not null) as opened
    `);
    return stats;

  }, undefined, { debug: true });
}
