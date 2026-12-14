import { sql, type SQLWrapper } from "drizzle-orm";

type AssignmentReference = {
  id: SQLWrapper;
  drawId: SQLWrapper;
  receiverId: SQLWrapper;
  kind: SQLWrapper;
};

export function assignmentReceiverName(assignment: AssignmentReference, receiverName: SQLWrapper) {
  return sql<string>`case when ${assignment.kind} = 'baby' then
    ${receiverName} || ' - Regalo ' || (
      select count(*) from assignments gift_sibling
      where gift_sibling.draw_id = ${assignment.drawId}
        and gift_sibling.receiver_id = ${assignment.receiverId}
        and gift_sibling.kind = 'baby'
        and gift_sibling.id <= ${assignment.id}
    )::text
    else ${receiverName} end`;
}
