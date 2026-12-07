DROP INDEX "draw_editions_one_final_per_year_idx";--> statement-breakpoint
DROP INDEX "draw_editions_family_history_idx";--> statement-breakpoint
CREATE INDEX "draw_editions_family_history_idx" ON "draw_editions" USING btree ("family_id","created_at" DESC NULLS FIRST,"id" DESC NULLS FIRST);--> statement-breakpoint
ALTER TABLE "draw_editions" DROP COLUMN "year";--> statement-breakpoint
ALTER TABLE "draw_editions" DROP COLUMN "kind";--> statement-breakpoint
DROP TYPE "public"."edition_kind";