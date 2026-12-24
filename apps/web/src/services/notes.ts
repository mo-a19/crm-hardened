import { db } from "@/db";
import { notes, objects, records } from "@/db/schema";
import { eq, and, desc, sql } from "drizzle-orm";
import { batchGetRecordDisplayNames } from "./display-names";

export interface NoteData {
  id: string;
  recordId: string;
  title: string;
  content: unknown;
  createdBy: string | null;
  createdAt: Date;
  updatedAt: Date;
  recordDisplayName?: string;
  objectSlug?: string;
  objectName?: string;
}

// ─── Workspace verification ──────────────────────────────────────────

/** Verify that a note belongs to a given workspace via records → objects chain. */
export async function verifyNoteWorkspace(noteId: string, workspaceId: string): Promise<boolean> {
  const [row] = await db
    .select({ id: notes.id })
    .from(notes)
    .innerJoin(records, eq(notes.recordId, records.id))
    .innerJoin(objects, eq(records.objectId, objects.id))
    .where(and(eq(notes.id, noteId), eq(objects.workspaceId, workspaceId)))
    .limit(1);
  return !!row;
}

// ─── CRUD ────────────────────────────────────────────────────────────

export async function listNotes(workspaceId: string, options: { limit?: number; offset?: number } = {}) {
  const { limit = 50, offset = 0 } = options;

  const where = eq(objects.workspaceId, workspaceId);
  const [joined, [countResult]] = await Promise.all([
    db
      .select({ note: notes })
      .from(notes)
      .innerJoin(records, eq(notes.recordId, records.id))
      .innerJoin(objects, eq(records.objectId, objects.id))
      .where(where)
      .orderBy(desc(notes.updatedAt))
      .limit(limit)
      .offset(offset),
    db
      .select({ count: sql<number>`count(*)` })
      .from(notes)
      .innerJoin(records, eq(notes.recordId, records.id))
      .innerJoin(objects, eq(records.objectId, objects.id))
      .where(where),
  ]);
  const noteRows = joined.map((row) => row.note);

  // Batch-resolve display names for all records referenced by notes
  const noteRecordIds = [...new Set(noteRows.map((n) => n.recordId))];
  const displayMap = await batchGetRecordDisplayNames(noteRecordIds);

  const enriched: NoteData[] = noteRows.map((note) => {
    const info = displayMap.get(note.recordId);
    return {
      ...note,
      recordDisplayName: info?.displayName || "Unknown",
      objectSlug: info?.objectSlug || "",
      objectName: info?.objectName || "",
    };
  });

  return { notes: enriched, total: Number(countResult.count) };
}

export async function getNotesForRecord(recordId: string) {
  return db
    .select()
    .from(notes)
    .where(eq(notes.recordId, recordId))
    .orderBy(desc(notes.updatedAt));
}

export async function getNote(noteId: string) {
  const [note] = await db
    .select()
    .from(notes)
    .where(eq(notes.id, noteId))
    .limit(1);
  return note || null;
}

export async function createNote(
  recordId: string,
  title: string,
  content: unknown,
  createdBy: string | null
) {
  const [note] = await db
    .insert(notes)
    .values({ recordId, title, content, createdBy })
    .returning();
  return note;
}

export async function updateNote(
  noteId: string,
  updates: { title?: string; content?: unknown }
) {
  const [note] = await db
    .update(notes)
    .set({
      ...(updates.title !== undefined && { title: updates.title }),
      ...(updates.content !== undefined && { content: updates.content }),
      updatedAt: new Date(),
    })
    .where(eq(notes.id, noteId))
    .returning();
  return note;
}

export async function deleteNote(noteId: string) {
  const [note] = await db
    .delete(notes)
    .where(eq(notes.id, noteId))
    .returning();
  return note;
}
