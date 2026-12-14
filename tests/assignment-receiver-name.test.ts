import assert from "node:assert/strict";
import test from "node:test";
import { sql } from "drizzle-orm";
import { alias, PgDialect } from "drizzle-orm/pg-core";
import { assignments, drawParticipants } from "../src/db/schema";
import { assignmentReceiverName } from "../src/db/queries/assignment-receiver-name";

const dialect = new PgDialect();
const receiver = alias(drawParticipants, "receiver");

test("receiver labels use the same sibling scope in panel and locked opening projections", () => {
  const panel = dialect.sqlToQuery(assignmentReceiverName(assignments, receiver.name));
  const opening = dialect.sqlToQuery(assignmentReceiverName(alias(assignments, "a"), receiver.name));
  assert.equal(opening.sql, panel.sql.replaceAll('"assignments".', '"a".'));
  assert.deepEqual(panel.params, []);
  assert.match(panel.sql, /case when "assignments"\."kind" = 'baby' then/);
  assert.match(panel.sql, /"receiver"\."name" \|\| ' - Regalo '/);
  assert.match(panel.sql, /gift_sibling\.draw_id = "assignments"\."draw_id"/);
  assert.match(panel.sql, /gift_sibling\.receiver_id = "assignments"\."receiver_id"/);
  assert.match(panel.sql, /gift_sibling\.kind = 'baby'/);
  assert.match(panel.sql, /gift_sibling\.id <= "assignments"\."id"/);
  assert.match(panel.sql, /else "receiver"\."name" end/);
});

test("individual token filtering stays outside the complete read-only sibling count", () => {
  const query = dialect.sqlToQuery(sql`select ${assignmentReceiverName(assignments, receiver.name)}
    from ${assignments} join ${receiver} on ${assignments.receiverId} = ${receiver.id}
    where ${assignments.revealTokenHash} = ${"synthetic-token-hash"}`);
  const count = query.sql.slice(query.sql.indexOf("select count(*)"), query.sql.indexOf(")::text"));
  assert.doesNotMatch(count, /token|opened_at|created_at|giver_id/);
  assert.doesNotMatch(query.sql, /\b(update|insert|delete)\b/i);
  assert.deepEqual(query.params, ["synthetic-token-hash"]);
});
