CREATE TYPE "public"."assignment_kind" AS ENUM('adult', 'baby');
--> statement-breakpoint
ALTER TABLE "edition_participants" ADD COLUMN "can_give_to_babies" boolean DEFAULT false NOT NULL;
--> statement-breakpoint
ALTER TABLE "draw_participants" ADD COLUMN "can_give_to_babies" boolean DEFAULT false NOT NULL;
--> statement-breakpoint
ALTER TABLE "draw_participants" ALTER COLUMN "can_give_to_babies" DROP DEFAULT;
--> statement-breakpoint
ALTER TABLE "assignments" ADD COLUMN "kind" "assignment_kind" DEFAULT 'adult' NOT NULL;
--> statement-breakpoint
UPDATE draw_rules r
SET config = jsonb_set(
  r.config,
  '{lastUsed}',
  to_jsonb(greatest(
    CASE WHEN r.config->>'lastUsed' ~ '^[0-9]+$' THEN (r.config->>'lastUsed')::numeric ELSE 0 END,
    impacted.max_attempt
  )),
  true
)
FROM (
  SELECT d.edition_id, max(d.attempt_number)::numeric AS max_attempt
  FROM draws d
  WHERE EXISTS (SELECT 1 FROM assignments a WHERE a.draw_id = d.id AND a.giver_island_id IS NOT NULL)
  GROUP BY d.edition_id
) impacted
WHERE r.edition_id = impacted.edition_id AND r.type = 'ATTEMPT_COUNTER';
--> statement-breakpoint
INSERT INTO draw_rules (edition_id, type, enabled, config)
SELECT impacted.edition_id, 'ATTEMPT_COUNTER', true, jsonb_build_object('lastUsed', impacted.max_attempt)
FROM (
  SELECT d.edition_id, max(d.attempt_number)::numeric AS max_attempt
  FROM draws d
  WHERE EXISTS (SELECT 1 FROM assignments a WHERE a.draw_id = d.id AND a.giver_island_id IS NOT NULL)
  GROUP BY d.edition_id
) impacted
WHERE NOT EXISTS (
  SELECT 1 FROM draw_rules r WHERE r.edition_id = impacted.edition_id AND r.type = 'ATTEMPT_COUNTER'
);
--> statement-breakpoint
UPDATE draw_editions
SET status = 'ready', updated_at = now()
WHERE id IN (
  SELECT d.edition_id
  FROM draws d
  WHERE EXISTS (SELECT 1 FROM assignments a WHERE a.draw_id = d.id AND a.giver_island_id IS NOT NULL)
);
--> statement-breakpoint
DELETE FROM draws d
WHERE EXISTS (SELECT 1 FROM assignments a WHERE a.draw_id = d.id AND a.giver_island_id IS NOT NULL);
--> statement-breakpoint
ALTER TABLE "edition_participants" DROP CONSTRAINT "edition_participants_baby_roles_check";
--> statement-breakpoint
ALTER TABLE "edition_participants" ADD CONSTRAINT "edition_participants_baby_roles_check"
  CHECK (NOT "is_baby" OR (NOT "can_give" AND NOT "can_give_to_babies" AND "can_receive" AND "preferred_channel" IS NULL));
--> statement-breakpoint
DROP INDEX "assignments_draw_giver_idx";
--> statement-breakpoint
DROP INDEX "assignments_draw_giver_island_idx";
--> statement-breakpoint
DROP INDEX "assignments_draw_receiver_idx";
--> statement-breakpoint
ALTER TABLE "assignments" DROP CONSTRAINT "assignments_exactly_one_giver_check";
--> statement-breakpoint
ALTER TABLE "assignments" DROP CONSTRAINT "assignments_giver_island_id_draw_islands_id_fk";
--> statement-breakpoint
ALTER TABLE "assignments" ALTER COLUMN "giver_id" SET NOT NULL;
--> statement-breakpoint
ALTER TABLE "assignments" DROP COLUMN "giver_island_id";
--> statement-breakpoint
DROP TABLE "draw_islands";
--> statement-breakpoint
ALTER TABLE "edition_island_configs" DROP CONSTRAINT "edition_island_configs_representative_participant_id_participants_id_fk";
--> statement-breakpoint
ALTER TABLE "edition_island_configs" DROP COLUMN "representative_participant_id";
--> statement-breakpoint
CREATE UNIQUE INDEX "assignments_draw_giver_kind_idx" ON "assignments" USING btree ("draw_id","giver_id","kind");
--> statement-breakpoint
CREATE UNIQUE INDEX "assignments_draw_adult_receiver_idx" ON "assignments" USING btree ("draw_id","receiver_id") WHERE "assignments"."kind" = 'adult';
--> statement-breakpoint
CREATE UNIQUE INDEX "assignments_draw_giver_receiver_kind_idx" ON "assignments" USING btree ("draw_id","giver_id","receiver_id","kind");
