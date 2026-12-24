-- The same record could be in a list twice. Keep the oldest one.
DELETE FROM "list_entries" a USING "list_entries" b
WHERE a."list_id" = b."list_id" AND a."record_id" = b."record_id" AND (a."created_at", a."id") > (b."created_at", b."id");--> statement-breakpoint
-- Two list fields with the same short name: give the later ones a new name.
UPDATE "list_attributes" a SET "slug" = a."slug" || '-' || left(a."id", 8)
WHERE EXISTS (SELECT 1 FROM "list_attributes" b WHERE b."list_id" = a."list_id" AND b."slug" = a."slug" AND b."id" < a."id");--> statement-breakpoint
DROP INDEX IF EXISTS "list_entries_list_record";--> statement-breakpoint
CREATE UNIQUE INDEX "list_attributes_list_slug" ON "list_attributes" USING btree ("list_id","slug");--> statement-breakpoint
CREATE UNIQUE INDEX "list_entries_list_record_unique" ON "list_entries" USING btree ("list_id","record_id");
