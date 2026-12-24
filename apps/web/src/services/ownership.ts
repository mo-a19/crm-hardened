import { db } from "@/db";
import { attributes, listAttributes, listEntries, objects, records, selectOptions, statuses, workspaceMembers } from "@/db/schema";
import { and, eq, inArray } from "drizzle-orm";
import { InputError } from "@/lib/errors";

// Every id that arrives from outside must be checked against the workspace
// of the person sending it. These helpers are the one place that does it.

function idList(ids: unknown, what: string): string[] {
  if (!Array.isArray(ids) || ids.some((id) => typeof id !== "string")) {
    throw new InputError(`${what} must be a list of ids`);
  }
  return [...new Set(ids as string[])];
}

export async function requireRecords(ids: unknown, workspaceId: string) {
  const wanted = idList(ids, "Records");
  if (wanted.length === 0) return wanted;
  const found = await db
    .select({ id: records.id })
    .from(records)
    .innerJoin(objects, eq(records.objectId, objects.id))
    .where(and(inArray(records.id, wanted), eq(objects.workspaceId, workspaceId)));
  if (found.length !== wanted.length) throw new InputError("Record not found");
  return wanted;
}

export async function requireMembers(ids: unknown, workspaceId: string) {
  const wanted = idList(ids, "Assignees");
  if (wanted.length === 0) return wanted;
  const found = await db
    .select({ id: workspaceMembers.userId })
    .from(workspaceMembers)
    .where(and(inArray(workspaceMembers.userId, wanted), eq(workspaceMembers.workspaceId, workspaceId)));
  if (found.length !== wanted.length) throw new InputError("That person is not in this workspace");
  return wanted;
}

export async function findAttribute(attributeId: string, workspaceId: string) {
  const [row] = await db
    .select({ attribute: attributes })
    .from(attributes)
    .innerJoin(objects, eq(attributes.objectId, objects.id))
    .where(and(eq(attributes.id, attributeId), eq(objects.workspaceId, workspaceId)))
    .limit(1);
  return row?.attribute ?? null;
}

/** True when a select option or a status belongs to a field of this workspace. */
export async function ownsOption(optionId: string, kind: "select" | "status", workspaceId: string) {
  const table = kind === "select" ? selectOptions : statuses;
  const [row] = await db.select({ attributeId: table.attributeId }).from(table).where(eq(table.id, optionId)).limit(1);
  return !!row && !!(await findAttribute(row.attributeId, workspaceId));
}

export async function listHasAttribute(listId: string, attributeId: string) {
  const [row] = await db
    .select({ id: listAttributes.id })
    .from(listAttributes)
    .where(and(eq(listAttributes.id, attributeId), eq(listAttributes.listId, listId)))
    .limit(1);
  return !!row;
}

export async function listHasEntry(listId: string, entryId: string) {
  const [row] = await db
    .select({ id: listEntries.id })
    .from(listEntries)
    .where(and(eq(listEntries.id, entryId), eq(listEntries.listId, listId)))
    .limit(1);
  return !!row;
}
