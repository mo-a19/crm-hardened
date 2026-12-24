ALTER TABLE "tasks" ADD COLUMN IF NOT EXISTS "workspace_id" text;--> statement-breakpoint
UPDATE "tasks" SET "workspace_id" = COALESCE(
  (SELECT m."workspace_id" FROM "workspace_members" m WHERE m."user_id" = "tasks"."created_by" ORDER BY m."created_at" LIMIT 1),
  (SELECT w."id" FROM "workspaces" w ORDER BY w."created_at" LIMIT 1)
) WHERE "workspace_id" IS NULL;--> statement-breakpoint
ALTER TABLE "tasks" ALTER COLUMN "workspace_id" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "tasks" DROP CONSTRAINT IF EXISTS "tasks_workspace_id_workspaces_id_fk";--> statement-breakpoint
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "tasks_workspace_id" ON "tasks" USING btree ("workspace_id");
